// Charte Dropamine : fond sombre, or, goutte. Titres en Cormorant (OFL, dans l'exe), texte en Georgia (police de Windows).
// Les contrôles dérivent des contrôles standard : clavier et lecteurs d'écran marchent comme d'habitude.
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace DropamineClient
{
    public static class Theme
    {
        public static readonly Color Bg = Color.FromArgb(0x0e, 0x0a, 0x07), Panel = Color.FromArgb(0x19, 0x13, 0x0d), Panel2 = Color.FromArgb(0x22, 0x1a, 0x11),
            Line = Color.FromArgb(0x3c, 0x2f, 0x1e), Gold = Color.FromArgb(0xe8, 0xc8, 0x8a), Edge = Color.FromArgb(0xc4, 0x9a, 0x5c),
            Cream = Color.FromArgb(0xef, 0xe2, 0xc6), Muted = Color.FromArgb(0xa8, 0x94, 0x6f), Green = Color.FromArgb(0x8f, 0xbf, 0x6a), Red = Color.FromArgb(0xe0, 0x7a, 0x5f);

        static PrivateFontCollection fonts;
        static FontFamily caps, head;
        static IntPtr memCaps, memHead;   // GDI+ lit la police dans cette mémoire : jamais libérée
        public static float Scale = 1;
        public static Font Brand, Title, Body, Note, Code, Strong;

        public static int S(int px) { return (int)Math.Round(px * Scale); }

        public static void Init(float dpi)
        {
            if (Body != null) return;
            Scale = dpi / 96f;
            fonts = new PrivateFontCollection();
            memCaps = Load("caps.ttf.gz"); memHead = Load("head.ttf.gz");
            foreach (FontFamily f in fonts.Families) if (f.Name.IndexOf("SC", StringComparison.Ordinal) >= 0) caps = f; else head = f;
            Brand = Make(caps, 27); Title = Make(head, 29); Code = new Font("Consolas", 46 * Scale, FontStyle.Bold, GraphicsUnit.Pixel);   // 0/O et 1/I bien distincts
            Body = new Font("Georgia", 16 * Scale, GraphicsUnit.Pixel);
            Strong = new Font("Georgia", 17 * Scale, FontStyle.Bold, GraphicsUnit.Pixel);
            Note = new Font("Georgia", 14 * Scale, GraphicsUnit.Pixel);
        }

        static Font Make(FontFamily f, float px)
        {
            if (f == null) return new Font("Georgia", px * 0.82f * Scale, GraphicsUnit.Pixel);
            FontStyle st = f.IsStyleAvailable(FontStyle.Regular) ? FontStyle.Regular : f.IsStyleAvailable(FontStyle.Bold) ? FontStyle.Bold : FontStyle.Italic;
            return new Font(f, px * Scale, st, GraphicsUnit.Pixel);
        }

        public static byte[] Resource(string name)
        {
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            {
                if (name.EndsWith(".gz", StringComparison.Ordinal))
                    using (GZipStream z = new GZipStream(s, CompressionMode.Decompress)) using (MemoryStream m = new MemoryStream()) { z.CopyTo(m); return m.ToArray(); }
                using (MemoryStream m = new MemoryStream()) { s.CopyTo(m); return m.ToArray(); }
            }
        }

        static IntPtr Load(string res)
        {
            byte[] b = Resource(res);
            IntPtr p = Marshal.AllocCoTaskMem(b.Length);
            Marshal.Copy(b, 0, p, b.Length);
            fonts.AddMemoryFont(p, b.Length);
            return p;
        }

        public static GraphicsPath Round(RectangleF r, float d)
        {
            GraphicsPath p = new GraphicsPath();
            p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure(); return p;
        }

        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int size);
        [DllImport("uxtheme.dll", CharSet = CharSet.Unicode)] static extern int SetWindowTheme(IntPtr h, string app, string id);
        [DllImport("kernel32.dll")] static extern bool SetProcessWorkingSetSize(IntPtr p, IntPtr min, IntPtr max);
        [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
        // fenêtre cachée : rend à Windows (donc au jeu) la mémoire vive qui ne sert pas
        public static void Trim() { GC.Collect(); SetProcessWorkingSetSize(GetCurrentProcess(), new IntPtr(-1), new IntPtr(-1)); }
        public static void DarkTitle(IntPtr h)
        {
            int on = 1;
            try { if (DwmSetWindowAttribute(h, 20, ref on, 4) != 0) DwmSetWindowAttribute(h, 19, ref on, 4); }
            catch (DllNotFoundException) { }
            catch (EntryPointNotFoundException) { }
        }
        public static void DarkScroll(IntPtr h)
        {
            try { SetWindowTheme(h, "DarkMode_Explorer", null); }
            catch (DllNotFoundException) { }
            catch (EntryPointNotFoundException) { }
        }
    }

    public enum Look { Gold, Ghost, Link }

    public class Btn : Button
    {
        readonly Look look; bool hot, down;
        public Btn(string text, Look l)
        {
            look = l; Text = text; Cursor = Cursors.Hand;
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.SupportsTransparentBackColor, true);
            BackColor = Color.Transparent; Font = l == Look.Link ? Theme.Note : Theme.Body;
            Size z = TextRenderer.MeasureText(text, Font, Size.Empty, TextFormatFlags.NoPadding);
            Size = l == Look.Link ? new Size(z.Width + Theme.S(8), z.Height + Theme.S(10)) : new Size(z.Width + Theme.S(40), Theme.S(44));
        }
        protected override void OnMouseEnter(EventArgs e) { hot = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { hot = down = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnMouseDown(MouseEventArgs e) { down = true; Invalidate(); base.OnMouseDown(e); }
        protected override void OnMouseUp(MouseEventArgs e) { down = false; Invalidate(); base.OnMouseUp(e); }
        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias;
            Color back = Parent != null ? Parent.BackColor : Theme.Bg, text;
            using (SolidBrush b = new SolidBrush(back)) g.FillRectangle(b, ClientRectangle);
            RectangleF r = new RectangleF(1, 1, Width - 3, Height - 3);
            if (look == Look.Link) text = hot ? Theme.Cream : Theme.Gold;
            else using (GraphicsPath p = Theme.Round(r, Theme.S(10)))
                {
                    Color fill = look == Look.Gold ? (down ? Theme.Edge : hot ? Color.FromArgb(0xf4, 0xda, 0xa6) : Theme.Gold) : (down ? Theme.Bg : hot ? Theme.Line : Theme.Panel2);
                    if (!Enabled) fill = Theme.Panel2;
                    using (SolidBrush b = new SolidBrush(fill)) g.FillPath(b, p);
                    if (look == Look.Ghost || !Enabled) using (Pen n = new Pen(Theme.Line)) g.DrawPath(n, p);
                    text = !Enabled ? Theme.Muted : look == Look.Gold ? Theme.Bg : Theme.Cream;
                }
            if (Focused && ShowFocusCues)
                using (GraphicsPath p = Theme.Round(new RectangleF(3, 3, Width - 7, Height - 7), Theme.S(8)))
                using (Pen n = new Pen(look == Look.Gold ? Theme.Bg : Theme.Edge, 2)) g.DrawPath(n, p);
            TextRenderer.DrawText(g, Text, Font, ClientRectangle, text, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding);
            if (look == Look.Link)
            {
                Size z = TextRenderer.MeasureText(g, Text, Font, Size.Empty, TextFormatFlags.NoPadding);
                int y = (Height + z.Height) / 2; using (Pen n = new Pen(Theme.Edge)) g.DrawLine(n, (Width - z.Width) / 2, y, (Width + z.Width) / 2, y);
            }
        }
    }

    // case à cocher ; avec State, une ligne de personnage (nom, détail, état à droite)
    public class Check : CheckBox
    {
        public string Detail, State; public Color StateColor = Theme.Muted;
        public Check(string text, int width)
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
            AutoSize = false; Text = text; Font = Theme.Body; Cursor = Cursors.Hand; Size = new Size(width, Theme.S(34));
        }
        protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); Invalidate(); }
        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias;
            using (SolidBrush b = new SolidBrush(Parent != null ? Parent.BackColor : Theme.Bg)) g.FillRectangle(b, ClientRectangle);
            int s = Theme.S(20), y = (Height - s) / 2, x = Theme.S(2);
            using (GraphicsPath p = Theme.Round(new RectangleF(x, y, s, s), Theme.S(6)))
            {
                using (SolidBrush b = new SolidBrush(Checked ? Theme.Gold : Theme.Bg)) g.FillPath(b, p);
                using (Pen n = new Pen(Enabled ? (Checked ? Theme.Gold : Theme.Edge) : Theme.Line, Math.Max(1, Theme.Scale * 1.4f))) g.DrawPath(n, p);
            }
            if (Checked)
                using (Pen n = new Pen(Theme.Bg, Theme.Scale * 2.6f))
                { n.StartCap = n.EndCap = LineCap.Round; g.DrawLines(n, new PointF[] { new PointF(x + s * .24f, y + s * .53f), new PointF(x + s * .43f, y + s * .72f), new PointF(x + s * .77f, y + s * .3f) }); }
            TextFormatFlags f = TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix;
            int left = x + s + Theme.S(12), right = Width - Theme.S(4);
            if (State != null)
            {
                int w = TextRenderer.MeasureText(g, State, Theme.Note, Size.Empty, f).Width;
                TextRenderer.DrawText(g, State, Theme.Note, new Rectangle(right - w, 0, w, Height), StateColor, f);
                right -= w + Theme.S(12);
            }
            int tw = Math.Min(TextRenderer.MeasureText(g, Text, Font, Size.Empty, f).Width, right - left);
            TextRenderer.DrawText(g, Text, Font, new Rectangle(left, 0, tw, Height), Enabled ? Theme.Cream : Theme.Muted, f | TextFormatFlags.EndEllipsis);
            left += tw + Theme.S(10);
            if (Detail != null && left < right) TextRenderer.DrawText(g, Detail, Theme.Note, new Rectangle(left, 0, right - left, Height), Theme.Muted, f | TextFormatFlags.EndEllipsis);
            if (Focused && ShowFocusCues) using (Pen n = new Pen(Theme.Edge)) g.DrawRectangle(n, 0, 0, Width - 1, Height - 1);
        }
    }

    // cadre : panneau avec filet
    public class Card : Panel
    {
        public Card() { SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true); BackColor = Theme.Panel; }
        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            if (AutoScroll) return;
            using (Pen n = new Pen(Theme.Line)) e.Graphics.DrawRectangle(n, 0, 0, Width - 1, Height - 1);
        }
    }

    public class Dot : Control
    {
        public Dot(Color c) { SetStyle(ControlStyles.Selectable, false); TabStop = false; ForeColor = c; Size = new Size(Theme.S(13), Theme.S(13)); }
        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using (SolidBrush b = new SolidBrush(ForeColor)) e.Graphics.FillEllipse(b, 0.5f, 0.5f, Width - 2, Height - 2);
        }
    }
}
