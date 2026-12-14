// Fenêtre et icône près de l'horloge. Un écran à la fois : accord, liaison, code, principal. L'écran n'est reconstruit que si
// ce qu'il montre a changé ; cachée, la fenêtre ne fait rien.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Windows.Forms;

namespace DropamineClient
{
    public class MainForm : Form
    {
        const int W = 500, H = 700, Pad = 28;
        readonly Settings set; readonly Engine engine;
        readonly Timer clock = new Timer();
        readonly Icon icon;
        readonly Bitmap drop;
        NotifyIcon tray; MenuItem mOpen, mPause, mQuit;
        Label left;               // compte à rebours du code
        string shown = "";        // signature de l'écran affiché
        bool quitting;
        int y;                    // position de la pile en cours
        public Action<string> Browse;   // ouverture d'un lien ; remplacée pendant les essais

        public MainForm(Settings s, Engine e)
        {
            set = s; engine = e;
            using (Graphics g = CreateGraphics()) Theme.Init(g.DpiX);
            Browse = OpenUrl;
            using (MemoryStream m = new MemoryStream(Theme.Resource("app.ico"))) icon = new Icon(m, SystemInformation.SmallIconSize);
            using (MemoryStream m = new MemoryStream(Theme.Resource("drop.png"))) using (Image i = Image.FromStream(m)) drop = new Bitmap(i, Theme.S(48), Theme.S(48));
            Text = "Dropamine Client"; Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) ?? icon;
            AutoScaleMode = AutoScaleMode.None; FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen; BackColor = Theme.Bg; ForeColor = Theme.Cream; Font = Theme.Body; DoubleBuffered = true;
            // petit écran : la fenêtre se réduit et défile
            int max = Screen.PrimaryScreen.WorkingArea.Height - Theme.S(48);
            ClientSize = new Size(Theme.S(W), Math.Min(Theme.S(H), max));
            if (max < Theme.S(H)) { AutoScroll = true; ClientSize = new Size(Theme.S(W) + SystemInformation.VerticalScrollBarWidth, max); }
            IntPtr force = Handle;   // BeginInvoke doit marcher même fenêtre jamais montrée (--tray)
            GC.KeepAlive(force);
            clock.Interval = 1000; clock.Tick += delegate { Countdown(); };
            engine.Changed += delegate { Ui(Render); };
            engine.OpenSite += delegate(string code) { Ui(delegate { if (!set.Test) OpenLink(code); }); };
            engine.Relink += delegate { Ui(delegate { if (tray != null && !Visible) tray.ShowBalloonTip(8000, "Dropamine Client", T("trayRelink"), ToolTipIcon.Info); }); };
            Render();
        }

        protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Theme.DarkTitle(Handle); }

        string T(string k, params object[] a) { return Texts.Get(set.Lang, k, a); }

        void Ui(Action a)
        {
            try { if (!quitting && IsHandleCreated && !IsDisposed) BeginInvoke(a); }
            catch (InvalidOperationException) { }   // fenêtre en train de se fermer
        }

        static void OpenUrl(string url)
        {
            try { using (Process.Start(url)) { } }
            catch (System.ComponentModel.Win32Exception) { }
            catch (FileNotFoundException) { }
        }
        void OpenLink(string code) { Browse(Program.Site + "?p=join&link=" + Uri.EscapeDataString(code)); }

        // ---------- près de l'horloge
        public void CreateTray()
        {
            tray = new NotifyIcon(); tray.Icon = icon; tray.Text = "Dropamine Client";
            mOpen = new MenuItem("", delegate { Open(); }); mOpen.DefaultItem = true;
            mPause = new MenuItem("", delegate { TogglePause(); });
            mQuit = new MenuItem("", delegate { Quit(); });
            tray.ContextMenu = new ContextMenu(new MenuItem[] { mOpen, mPause, new MenuItem("-"), mQuit });
            tray.MouseClick += delegate(object o, MouseEventArgs e) { if (e.Button == MouseButtons.Left) Open(); };
            tray.BalloonTipClicked += delegate { Open(); };
            tray.Visible = true;
            TrayTexts(engine.View());
        }

        void TrayTexts(Snapshot v)
        {
            if (tray == null) return;
            mOpen.Text = T("open"); mQuit.Text = T("quit");
            mPause.Text = T(set.Paused ? "resume" : "pause"); mPause.Enabled = v.Linked;
            string t = "Dropamine Client";
            if (v.Linked) t += " : " + StatusTitle(v); else if (v.NeedRelink) t += " : " + T("lAgainTitle");
            tray.Text = t.Length > 63 ? t.Substring(0, 63) : t;
        }

        void Open() { shown = ""; if (Package.Family != null) Package.ReadStartup(); Render(true); Show(); if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); }
        public void ShowFromOther() { Ui(Open); }

        void Quit()
        {
            quitting = true; clock.Stop();
            if (tray != null) { tray.Visible = false; tray.Dispose(); tray = null; }
            Application.ExitThread();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            base.OnFormClosing(e);
            if (quitting) return;
            if (e.CloseReason != CloseReason.UserClosing || !set.Consent) { Quit(); return; }
            e.Cancel = true; Hide(); clock.Stop(); Theme.Trim();
            if (!set.TrayTold && tray != null)
            {
                lock (set) set.TrayTold = true;
                set.Save(); tray.ShowBalloonTip(6000, "Dropamine Client", T("trayStays"), ToolTipIcon.Info);
            }
        }

        // ---------- construction des écrans
        void Render() { Render(false); }
        public void Render(bool force)
        {
            if (quitting) return;
            Snapshot v = engine.View();
            TrayTexts(v);
            if (!Visible && !force && shown != "") { Theme.Trim(); return; }
            string sig = Signature(v);
            if (sig == shown) return;
            shown = sig;
            string focus = ActiveControl != null ? ActiveControl.Name : "";
            Control old = Controls["list"]; Point scroll = old == null ? Point.Empty : ((Panel)old).AutoScrollPosition;
            SuspendLayout();
            while (Controls.Count > 0) Controls[0].Dispose();
            left = null; clock.Stop();
            Header();
            if (!set.Consent) Consent();
            else if (v.Link == LinkState.Waiting && v.Code != null) Waiting(v);
            else if (!v.Linked) LinkScreen(v);
            else Main(v);
            ResumeLayout();
            Panel list = Controls["list"] as Panel;
            if (list != null) list.AutoScrollPosition = new Point(0, -scroll.Y);
            if (focus != "") { Control[] c = Controls.Find(focus, true); if (c.Length > 0) ActiveControl = c[0]; }
            Invalidate();
        }

        string Signature(Snapshot v)
        {
            StringBuilder b = new StringBuilder();
            b.Append(set.Lang).Append(set.Consent).Append(set.Paused).Append(set.Autostart).Append(set.Battletag).Append(set.LastName).Append(set.LastSent.Ticks).Append(DateTime.Now.DayOfYear);
            b.Append('|').Append(v.Linked).Append(v.NeedRelink).Append(v.LogoutFailed).Append(v.Link).Append(v.Code).Append(v.Status).Append(v.NextTry.Ticks / 600000000).Append(v.Folder).Append(v.Accounts).Append(v.VisibleMin).Append(v.LinkRetry.Ticks);
            b.Append(v.Site.MessageFr).Append(v.Site.MessageEn).Append(v.Site.NewVersion).Append(v.Site.Url).Append(v.Site.EveryMin);
            foreach (CharView c in v.Chars) b.Append('|').Append(c.Id).Append(c.Name).Append(c.Level).Append(c.Shared).Append(c.Problem).Append(c.Refusal).Append(c.Pending).Append(c.Sent.Ticks);
            return b.ToString();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            e.Graphics.DrawImage(drop, Theme.S(Pad - 4) + AutoScrollPosition.X, Theme.S(20) + AutoScrollPosition.Y);
            using (Pen n = new Pen(Theme.Line)) e.Graphics.DrawLine(n, Theme.S(Pad), Theme.S(82) + AutoScrollPosition.Y, Theme.S(W - Pad), Theme.S(82) + AutoScrollPosition.Y);
        }

        static int Inner { get { return Theme.S(W - 2 * Pad); } }

        Label Text_(Control to, string s, Font f, Color c, int x, int top, int width)
        {
            Label l = new Label();
            l.UseCompatibleTextRendering = f == Theme.Title || f == Theme.Brand;   // polices en mémoire : GDI+ seulement
            l.UseMnemonic = false; l.Font = f; l.ForeColor = c; l.BackColor = to.BackColor; l.Text = s;
            l.AutoSize = true; l.MaximumSize = new Size(width, 0); l.Location = new Point(x, top);
            to.Controls.Add(l);
            return l;
        }
        // texte sous le précédent
        Label Stack(string s, Font f, Color c, int gap)
        {
            Label l = Text_(this, s, f, c, Theme.S(Pad), y + Theme.S(gap), Inner);
            y = l.Bottom; return l;
        }
        Btn Button_(Control to, string name, string s, Look k, int x, int top, EventHandler click)
        {
            Btn b = new Btn(s, k); b.Name = name; b.Location = new Point(x, top); b.Click += click; to.Controls.Add(b); return b;
        }

        void Header()
        {
            Label t = Text_(this, "Dropamine Client", Theme.Brand, Theme.Gold, Theme.S(Pad + 50), 0, Inner);
            t.Top = Theme.S(44) - t.Height / 2;
            string other = set.Lang == "fr" ? "English" : "Français";
            Btn b = Button_(this, "lang", other, Look.Link, 0, 0, delegate
            {
                lock (set) set.Lang = set.Lang == "fr" ? "en" : "fr";
                set.Save(); Render();
            });
            b.Location = new Point(Theme.S(W - Pad) - b.Width, Theme.S(44) - b.Height / 2);
            y = Theme.S(90);
        }

        void Consent()
        {
            Stack(T("cTitle"), Theme.Title, Theme.Cream, 10);
            Stack(T("cIntro"), Theme.Body, Theme.Cream, 8);
            Card c = new Card(); c.Location = new Point(Theme.S(Pad), y + Theme.S(14)); c.Width = Inner; Controls.Add(c);
            Label a = Text_(c, T("cSent"), Theme.Strong, Theme.Gold, Theme.S(16), Theme.S(12), Inner - Theme.S(32));
            Label b = Text_(c, T("cList"), Theme.Body, Theme.Cream, Theme.S(16), a.Bottom + Theme.S(6), Inner - Theme.S(32));
            c.Height = b.Bottom + Theme.S(14); y = c.Bottom;
            Stack(T("cPublic"), Theme.Strong, Theme.Gold, 14);
            Stack(T("cNever"), Theme.Body, Theme.Muted, 8);
            Btn ok = Button_(this, "accept", T("accept"), Look.Gold, Theme.S(Pad), Theme.S(H - Pad - 44), delegate
            {
                lock (set) set.Consent = true;
                set.Save(); engine.Kick(); Render();
            });
            Button_(this, "quit", T("quit"), Look.Ghost, ok.Right + Theme.S(12), ok.Top, delegate { Quit(); });
        }

        void LinkScreen(Snapshot v)
        {
            Stack(T(v.NeedRelink ? "lAgainTitle" : "lTitle"), Theme.Title, Theme.Cream, 10);
            if (v.NeedRelink) Stack(T("lAgain"), Theme.Body, Theme.Gold, 8);
            Stack(T("lText"), Theme.Body, Theme.Cream, 10);
            bool busy = v.Link == LinkState.Starting;
            y += Theme.S(22);
            Btn b = Button_(this, "link", T("lBtn"), Look.Gold, Theme.S(Pad), y, delegate { engine.LinkStart(); Render(); });
            b.Enabled = !busy; y = b.Bottom;
            string m = busy ? "lStarting" : v.Link == LinkState.Expired ? "lExpired" : v.Link == LinkState.Offline ? "lOffline" : v.Link == LinkState.Soon ? "lSoon" : v.Link == LinkState.Limited ? "lLimited" : v.LogoutFailed ? "lLogoutFailed" : null;
            if (m != null) Stack(T(m, At(v.LinkRetry)), Theme.Body, busy ? Theme.Muted : v.Link == LinkState.Soon ? Theme.Gold : Theme.Red, 16);
            if (Message(v) != null) Stack(Message(v), Theme.Body, Theme.Gold, 16);
            Footer(v, false);
        }

        void Waiting(Snapshot v)
        {
            Stack(T("wTitle"), Theme.Title, Theme.Cream, 10);
            Stack(T("wText"), Theme.Body, Theme.Cream, 8);
            Card c = new Card(); c.Location = new Point(Theme.S(Pad), y + Theme.S(20)); c.Size = new Size(Inner, Theme.S(104)); Controls.Add(c);
            Label k = Text_(c, v.Code, Theme.Code, Theme.Gold, 0, 0, 0);
            k.Location = new Point((c.Width - k.Width) / 2, (c.Height - k.Height) / 2);
            y = c.Bottom;
            left = Stack(" ", Theme.Body, Theme.Muted, 16); left.Tag = v.CodeEnds;
            y += Theme.S(44);
            string code = v.Code;
            Btn b = Button_(this, "again", T("wOpen"), Look.Gold, Theme.S(Pad), y, delegate { OpenLink(code); });
            Button_(this, "cancel", T("cancel"), Look.Ghost, b.Right + Theme.S(12), y, delegate { engine.LinkCancel(); });
            Countdown(); clock.Start();
            Footer(v, false);
        }

        void Countdown()
        {
            if (left == null) { clock.Stop(); return; }
            TimeSpan t = (DateTime)left.Tag - DateTime.UtcNow;
            if (t < TimeSpan.Zero) t = TimeSpan.Zero;
            left.Text = T("wLeft", t.TotalSeconds >= 60 ? (int)Math.Ceiling(t.TotalMinutes) + " min" : (int)t.TotalSeconds + " s");
        }

        string At(DateTime utc) { return utc.ToLocalTime().ToString("HH:mm"); }
        string Day(DateTime utc)
        {
            DateTime d = utc.ToLocalTime();
            return d.Date == DateTime.Today ? T("today", d.ToString("HH:mm")) : T("onDay", d.ToString("d", System.Globalization.CultureInfo.GetCultureInfo(set.Lang == "fr" ? "fr-FR" : "en-GB")), d.ToString("HH:mm"));
        }

        string StatusTitle(Snapshot v) { return v.Status == Status.Waiting ? T("sWaiting", At(Soon(v.NextTry))) : T("s" + v.Status); }
        static DateTime Soon(DateTime t) { return t < DateTime.UtcNow ? DateTime.UtcNow : t; }

        void Main(Snapshot v)
        {
            // état
            Card c = new Card(); c.Location = new Point(Theme.S(Pad), y + Theme.S(12)); c.Width = Inner; Controls.Add(c);
            Status s = v.Status;
            Color dot = s == Status.UpToDate ? Theme.Green : s == Status.NoWow || s == Status.Unreadable || s == Status.OldAddon || s == Status.Refused || s == Status.Offline || s == Status.TooOld ? Theme.Red : s == Status.Paused || s == Status.SitePaused ? Theme.Muted : Theme.Gold;
            Label a = Text_(c, StatusTitle(v), Theme.Strong, Theme.Cream, Theme.S(40), Theme.S(14), Inner - Theme.S(56));
            Dot d = new Dot(dot); d.Location = new Point(Theme.S(16), a.Top + (Theme.Strong.Height - d.Height) / 2); d.BackColor = c.BackColor; c.Controls.Add(d);
            string more = s == Status.Offline || s == Status.Limited ? T("sRetry", At(Soon(v.NextTry)))
                : s == Status.Waiting ? T("sWaiting2", v.Site.EveryMin) : s == Status.Refused ? Why(v)
                : s == Status.UpToDate ? (v.VisibleMin > 0 ? T("visible", v.VisibleMin == 60 ? T("hour") : v.VisibleMin + " min") : null)
                : s == Status.TooOld || s == Status.SitePaused || s == Status.NoWow || s == Status.NoFile || s == Status.OldAddon || s == Status.Unreadable || s == Status.NoneShared || s == Status.Paused ? T("s" + s + "2") : null;
            int by = a.Bottom;
            if (more != null) by = Text_(c, more, Theme.Body, Theme.Cream, Theme.S(40), by + Theme.S(4), Inner - Theme.S(56)).Bottom;
            if (Message(v) != null) by = Text_(c, Message(v), Theme.Body, Theme.Gold, Theme.S(40), by + Theme.S(6), Inner - Theme.S(56)).Bottom;
            string last = set.LastSent == DateTime.MinValue ? T("never") : T("last", set.LastName, Day(set.LastSent));
            string acc = string.IsNullOrEmpty(set.Battletag) ? T("accountNo") : T("account", set.Battletag);
            c.Height = Text_(c, last + "\n" + acc, Theme.Note, Theme.Muted, Theme.S(40), by + Theme.S(6), Inner - Theme.S(56)).Bottom + Theme.S(14);
            y = c.Bottom;

            // bas de la fenêtre, de bas en haut
            int bottom = Footer(v, true);
            int bt = bottom - Theme.S(44 + 8);
            Btn p = Button_(this, "pause", T(set.Paused ? "resume" : "pause"), set.Paused ? Look.Gold : Look.Ghost, Theme.S(Pad), bt, delegate { TogglePause(); });
            Btn k = Button_(this, "check", T("check"), Look.Ghost, p.Right + Theme.S(12), bt, delegate { engine.CheckNow(); });
            k.Enabled = !set.Paused;
            Check auto = new Check(T("autostart"), Inner); auto.Name = "autostart"; auto.Checked = set.Autostart; auto.Location = new Point(Theme.S(Pad), bt - Theme.S(34 + 10)); auto.BackColor = Theme.Bg;
            auto.CheckedChanged += delegate
            {
                if (set.Test || !Package.Store) { set.Autostart = auto.Checked; return; }
                Package.SetStartup(auto.Checked, delegate(bool refused)
                {
                    Ui(delegate { Render(); if (refused) MessageBox.Show(this, T("autostartNo"), "Dropamine Client", MessageBoxButtons.OK, MessageBoxIcon.Information); });
                });
            };
            Controls.Add(auto);
            int fy = auto.Top - Theme.S(28);
            Btn f = Button_(this, "folder", T(v.Folder == null ? "choose" : "change"), Look.Link, 0, 0, delegate { PickFolder(); });
            f.Location = new Point(Theme.S(W - Pad) - f.Width, fy - Theme.S(4));
            Label fl = Text_(this, T("folder") + " : " + (v.Folder ?? T("folderNone")), Theme.Note, Theme.Muted, Theme.S(Pad), fy, 0);
            if (set.Lang == "en") fl.Text = T("folder") + ": " + (v.Folder ?? T("folderNone"));
            fl.AutoSize = false; fl.MaximumSize = Size.Empty; fl.AutoEllipsis = true; fl.Size = new Size(f.Left - Theme.S(Pad + 10), Theme.S(22));

            // personnages : prend la place qui reste
            if (v.Chars.Count == 0) return;
            Stack(T("chars"), Theme.Title, Theme.Cream, 12);
            Card l = new Card(); l.Name = "list"; l.Location = new Point(Theme.S(Pad), y + Theme.S(6));
            int rows = v.Chars.Count * Theme.S(36) + Theme.S(12), room = fy - Theme.S(12) - l.Top;
            l.Size = new Size(Inner, Math.Min(rows, room));
            bool scroll = rows > room;
            l.AutoScroll = scroll;
            Controls.Add(l); if (scroll) Theme.DarkScroll(l.Handle);
            int ry = Theme.S(6), rw = Inner - Theme.S(24) - (scroll ? SystemInformation.VerticalScrollBarWidth : 0);
            foreach (CharView x in v.Chars) { Row(l, x, ry, rw, v.Accounts > 1); ry += Theme.S(36); }
        }

        // mot du site (/client/config)
        string Message(Snapshot v) { return set.Lang == "fr" ? v.Site.MessageFr : v.Site.MessageEn; }
        string Why(Snapshot v)
        {
            CharView c = v.Chars.Find(delegate(CharView x) { return x.Refusal != null; });
            return c == null ? T("sRefused2") : c.Refusal == "optout" ? T("rOptout", c.Name) : c.Refusal == "not-yours" || c.Refusal == "level" ? T("rOldList", c.Name) : T("sRefused2");
        }

        void Row(Card l, CharView x, int top, int width, bool accounts)
        {
            Check r = new Check(x.Name, width); r.Name = "c:" + x.Id; r.Location = new Point(Theme.S(12), top); r.BackColor = l.BackColor;
            r.Detail = T("level", x.Level) + (x.Region == "" ? "" : " · " + x.Region.ToUpperInvariant()) + (accounts ? " · " + x.Account : "");
            bool off = x.Problem != null;
            r.Enabled = !off; r.Checked = x.Shared;
            string p = x.Problem, no = x.Refusal;
            r.State = p == "level" ? T("pLevel") : p == "long" ? T("pLong") : off ? T("pLine") : no == "optout" ? T("pOptout") : no == "not-yours" ? T("pMine") : no == "level" ? T("pOldLevel") : no != null ? T("pRefused") : !x.Shared ? T("pOff") : x.Pending ? T("pPending") : T("pSent");
            r.StateColor = no != null || (off && p != "level") ? Theme.Red : x.Shared && !x.Pending ? Theme.Green : x.Pending ? Theme.Gold : Theme.Muted;
            r.AccessibleName = x.Name + ", " + r.Detail + ", " + r.State;
            string id = x.Id;
            r.CheckedChanged += delegate
            {
                engine.Share(id, r.Checked); Ui(Render);
            };
            l.Controls.Add(r);
        }

        // liens du bas ; renvoie leur haut
        int Footer(Snapshot v, bool linked)
        {
            int top = Theme.S(H - 44);
            // version Store : les mises à jour viennent du Store, jamais de lien vers un .exe
            if (Package.Store)
            {
                if (v.Site.HasNew) Button_(this, "update", T("updateStore", v.Site.NewVersion), Look.Link, Theme.S(Pad - 4), top, delegate { Browse(Package.StoreLink); });
                else Text_(this, T("version", Program.Version), Theme.Note, Theme.Muted, Theme.S(Pad), top + Theme.S(5), Inner);
            }
            else Button_(this, "update", v.Site.HasNew ? T("updateNew", v.Site.NewVersion) : T("update", Program.Version), Look.Link, Theme.S(Pad - 4), top, delegate { Browse(v.Site.HasNew ? v.Site.Url : Program.Download); });
            Btn q = Button_(this, "quit", T("quit"), Look.Link, 0, top, delegate { Quit(); });
            q.Left = Theme.S(W - Pad + 4) - q.Width;
            Control r = q;
            if (linked)
            {
                Btn o = Button_(this, "logout", T("logout"), Look.Link, 0, top, delegate
                {
                    if (MessageBox.Show(this, T("logoutAsk"), "Dropamine Client", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) == DialogResult.OK) engine.Logout();
                });
                o.Left = q.Left - o.Width - Theme.S(2);
            }
            else
            {
                Btn o = Button_(this, "licences", T("licences"), Look.Link, 0, top, delegate { Licences(); });
                o.Left = q.Left - o.Width - Theme.S(2);
            }
            return top;
        }

        // licence de l'appli et des polices (la licence OFL demande de la joindre)
        void Licences()
        {
            using (Form f = new Form())
            {
                f.Text = T("licences"); f.Icon = Icon; f.StartPosition = FormStartPosition.CenterParent; f.ClientSize = new Size(Theme.S(640), Theme.S(520)); f.BackColor = Theme.Bg; f.MinimizeBox = false; f.ShowInTaskbar = false;
                TextBox t = new TextBox(); t.Multiline = true; t.ReadOnly = true; t.ScrollBars = ScrollBars.Vertical; t.Dock = DockStyle.Fill; t.BorderStyle = BorderStyle.None; t.BackColor = Theme.Panel; t.ForeColor = Theme.Cream; t.Font = Theme.Note;
                t.Text = (Encoding.UTF8.GetString(Theme.Resource("LICENSE")) + "\n\n==== Cormorant ====\n\n" + Encoding.UTF8.GetString(Theme.Resource("OFL.txt"))).Replace("\r\n", "\n").Replace("\n", "\r\n");
                t.Select(0, 0); f.Controls.Add(t);
                Theme.DarkTitle(f.Handle); Theme.DarkScroll(t.Handle);
                f.ShowDialog(this);
            }
        }

        void TogglePause()
        {
            lock (set) set.Paused = !set.Paused;
            set.Save(); engine.Kick(); Render();
        }

        void PickFolder()
        {
            using (FolderBrowserDialog d = new FolderBrowserDialog())
            {
                d.Description = T("folderPick"); d.ShowNewFolderButton = false;
                if (d.ShowDialog(this) != DialogResult.OK) return;
                string f = WowFinder.FromFolder(d.SelectedPath);
                if (f == null) { MessageBox.Show(this, T("folderBad"), "Dropamine Client", MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
                lock (set) set.Folder = f;
                set.Save(); engine.FolderChanged();
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) { quitting = true; clock.Dispose(); if (tray != null) { tray.Visible = false; tray.Dispose(); } drop.Dispose(); icon.Dispose(); }
            base.Dispose(disposing);
        }
    }
}
