// Lecture de Dropamine.lua (SavedVariables) : DONNÉES seulement, jamais exécutées. Tout est lu en octets, car une chaîne Lua
// est une suite d'octets (\195\169 = « é ») ; le décodage UTF-8 se fait une seule fois, à la fin de chaque chaîne gardée.
// Seules DropamineDB.export et la classe de chaque personnage (chars[clé].sheet, pour l'icône) sont gardées ; le reste est parcouru sans être gardé.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;

namespace DropamineClient
{
    public class LuaException : Exception { public LuaException(string m, int pos) : base(m + " (" + pos + ")") { } }

    // une ligne prête à l'envoi
    public class ExportLine
    {
        public string Id;        // compte WoW + clé de l'addon : reste sur ce PC
        public string Account;   // dossier du compte WoW : reste sur ce PC
        public string Name;
        public string Region;
        public string Guild;
        public int Level;
        public string Class;     // "MAGE"… ou null : montrée sur ce PC, absente de la ligne envoyée
        public string Line;
        public long At;
        string hash; public string Hash { get { return hash ?? (hash = Exports.UsefulHash(Line)); } }   // empreinte sans l’heure d’export
        public string Problem;   // null = envoyable ; "level", "long", "checksum", "format"
    }

    public class LuaReader
    {
        const int MaxDepth = 100;
        readonly byte[] s;
        int i;

        LuaReader(byte[] data) { s = data; i = 0; }

        // contenu de DropamineDB.export (clé → champs), ou null si la table n'existe pas (addon trop ancien)
        public static Dictionary<string, object> ReadExport(byte[] data)
        {
            return ReadExport(data, null);
        }

        public static Dictionary<string, object> ReadExport(byte[] data, Dictionary<string, string> classes)
        {
            LuaReader r = new LuaReader(data); r.classes = classes; return r.Whole();
        }
        Dictionary<string, string> classes;

        // chars = { ["clé"] = { sheet = { class = …, classFile = "MAGE" }, … } } : la classe seulement
        void Chars()
        {
            i++;
            for (; ; )
            {
                Blank();
                if (Peek() == '}') { i++; return; }
                string who = Key(2); Blank();
                if (Peek() != '{') Value(false, 2);
                else
                {
                    i++;
                    for (; ; )
                    {
                        Blank();
                        if (Peek() == '}') { i++; break; }
                        bool sheet = Key(3) == "sheet"; Dictionary<string, object> t = Value(sheet, 3) as Dictionary<string, object>;
                        if (sheet && t != null && who != null) classes[who] = Exports.ClassCode(t);
                        Blank(); if (Peek() == ',') i++;
                    }
                }
                Blank(); if (Peek() == ',') i++;
            }
        }

        Dictionary<string, object> Whole()
        {
            Dictionary<string, object> export = null;
            if (s.Length >= 3 && s[0] == 0xEF && s[1] == 0xBB && s[2] == 0xBF) i = 3;
            for (; ; )
            {
                Blank();
                if (i >= s.Length) return export;
                string name = Ident();
                if (name == null) throw Err("nom");
                Blank(); Expect('='); Blank();
                if (name == "DropamineDB" && Peek() == '{') export = Root();
                else Value(false, 0);
            }
        }

        // DropamineDB : seule la clé « export » est gardée
        Dictionary<string, object> Root()
        {
            Dictionary<string, object> export = null;
            i++;
            for (; ; )
            {
                Blank();
                if (Peek() == '}') { i++; return export; }
                string key = Key(1);
                if (key == "chars" && classes != null) { Blank(); if (Peek() == '{') { Chars(); Blank(); if (Peek() == ',') i++; continue; } }
                object v = Value(key == "export", 1);
                if (key == "export") export = v as Dictionary<string, object>;
                Blank(); if (Peek() == ',') i++;
            }
        }

        LuaException Err(string m) { return new LuaException(m, i); }
        int Peek() { return i < s.Length ? s[i] : -1; }
        int PeekAt(int k) { return k < s.Length ? s[k] : -1; }
        void Expect(char c) { if (Peek() != c) throw Err("attendu " + c); i++; }
        static bool Digit(int c) { return c >= '0' && c <= '9'; }
        static bool Letter(int c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_'; }

        void Blank()
        {
            for (; ; )
            {
                int c = Peek();
                if (c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == ';') i++;
                else if (c == '-' && PeekAt(i + 1) == '-')
                {
                    i += 2;
                    if (LongLevel() >= 0) LongString(false);
                    else while (i < s.Length && s[i] != '\n') i++;
                }
                else return;
            }
        }

        string Ident()
        {
            if (!Letter(Peek())) return null;
            int a = i;
            while (Letter(Peek()) || Digit(Peek())) i++;
            return Encoding.ASCII.GetString(s, a, i - a);
        }

        // niveau d'une chaîne longue [[ ou [==[ à la position courante, -1 sinon
        int LongLevel()
        {
            if (Peek() != '[') return -1;
            int k = i + 1, n = 0;
            while (PeekAt(k) == '=') { k++; n++; }
            return PeekAt(k) == '[' ? n : -1;
        }

        // clé explicite ([k] = ou nom =), ou null pour un élément de liste ; la position est alors sur la valeur
        string Key(int depth)
        {
            if (Peek() < 0) throw Err("}");
            if (Peek() == '[' && LongLevel() < 0)
            {
                i++;
                object k = Value(true, depth + 1);
                Blank(); Expect(']'); Blank(); Expect('=');
                return k == null ? "" : Convert.ToString(k, CultureInfo.InvariantCulture);
            }
            int save = i;
            string id = Ident();
            if (id != null)
            {
                Blank();
                if (Peek() == '=') { i++; return id; }
                i = save;
            }
            return null;
        }

        object Value(bool keep, int depth)
        {
            if (depth > MaxDepth) throw Err("profondeur");
            Blank();
            int c = Peek();
            if (c == '{') return Table(keep, depth);
            if (c == '"' || c == '\'') return Str(keep);
            if (c == '[' && LongLevel() >= 0) return LongString(keep);
            if (Letter(c))
            {
                string w = Ident();
                if (w == "true") return true;
                if (w == "false") return false;
                if (w == "nil") return null;
                if (w == "inf" || w == "nan") return 0.0;
                throw Err("valeur");
            }
            return Number();
        }

        object Table(bool keep, int depth)
        {
            Dictionary<string, object> t = keep ? new Dictionary<string, object>() : null;
            int n = 0;
            i++;
            for (; ; )
            {
                Blank();
                if (Peek() == '}') { i++; return t; }
                string key = Key(depth);
                object v = Value(keep, depth + 1);
                if (key == null) key = (++n).ToString(CultureInfo.InvariantCulture);
                if (keep && v != null) t[key] = v;
                Blank();
                if (Peek() == ',') i++;
            }
        }

        object Number()
        {
            int a = i;
            while (i < s.Length && (Letter(s[i]) || Digit(s[i]) || s[i] == '.' || s[i] == '-' || s[i] == '+' || s[i] == '#')) i++;
            if (i == a || i - a > 64) throw Err("valeur");
            string w = Encoding.ASCII.GetString(s, a, i - a);
            double d;
            if (double.TryParse(w, NumberStyles.Float, CultureInfo.InvariantCulture, out d)) return d;
            return 0.0;   // 1.#INF, -1.#IND, hexadécimal : jamais utiles ici
        }

        string Str(bool keep)
        {
            byte q = s[i++];
            MemoryStream b = keep ? new MemoryStream() : null;
            for (; ; )
            {
                if (i >= s.Length) throw Err("chaîne");
                byte c = s[i++];
                if (c == q) return keep ? Encoding.UTF8.GetString(b.GetBuffer(), 0, (int)b.Length) : "";
                if (c != '\\') { if (keep) b.WriteByte(c); continue; }
                if (i >= s.Length) throw Err("chaîne");
                byte d = s[i++];
                int o = d;   // \\ \" \' et saut de ligne échappé : l'octet lui-même
                if (d == 'n') o = '\n';
                else if (d == 'r') o = '\r';
                else if (d == 't') o = '\t';
                else if (d == 'a') o = 7;
                else if (d == 'b') o = 8;
                else if (d == 'f') o = 12;
                else if (d == 'v') o = 11;
                else if (Digit(d))
                {
                    o = d - '0';
                    for (int k = 0; k < 2 && Digit(Peek()); k++) o = o * 10 + (s[i++] - '0');
                    if (o > 255) throw Err("octet");
                }
                if (keep) b.WriteByte((byte)o);
            }
        }

        string LongString(bool keep)
        {
            int n = LongLevel();
            i += n + 2;
            if (Peek() == '\r') i++;
            if (Peek() == '\n') i++;
            int a = i;
            for (; i < s.Length; i++)
            {
                if (s[i] != ']') continue;
                int k = i + 1, m = 0;
                while (PeekAt(k) == '=') { k++; m++; }
                if (m == n && PeekAt(k) == ']')
                {
                    string r = keep ? Encoding.UTF8.GetString(s, a, i - a) : "";
                    i = k + 1;
                    return r;
                }
            }
            throw Err("chaîne longue");
        }
    }

    public static class Exports
    {
        public const string Prefix = "DROP:HS2:";
        public const int MaxLine = 128000, MinLevel = 10;

        // null = pas de table export (addon trop ancien)
        public static List<ExportLine> FromFile(byte[] data, string account)
        {
            Dictionary<string, string> classes = new Dictionary<string, string>(); Dictionary<string, object> ex = LuaReader.ReadExport(data, classes);
            if (ex == null) return null;
            List<ExportLine> list = new List<ExportLine>();
            foreach (KeyValuePair<string, object> kv in ex)
            {
                Dictionary<string, object> t = kv.Value as Dictionary<string, object>;
                if (t == null) continue;
                string line = Text(t, "line");
                if (line == null || !line.StartsWith(Prefix, StringComparison.Ordinal)) continue;
                ExportLine e = new ExportLine();
                e.Account = account;
                e.Id = account + "/" + kv.Key;
                e.Line = line;
                object at;
                e.At = t.TryGetValue("at", out at) && at is double ? (long)(double)at : 0;
                // la ligne fait foi pour ce qui est montré : c'est elle qui part
                e.Name = Field(line, "n");
                e.Region = (Field(line, "r") ?? "").ToLowerInvariant(); e.Guild = Field(line, "g");
                int lv;
                e.Level = int.TryParse(Field(line, "l"), NumberStyles.None, CultureInfo.InvariantCulture, out lv) ? lv : 0;
                e.Problem = Check(line, e);
                string cls; e.Class = classes.TryGetValue(kv.Key, out cls) ? cls : null;
                if (string.IsNullOrEmpty(e.Name)) e.Name = Text(t, "name") ?? kv.Key;
                list.Add(e);
            }
            return list;
        }

        // comme ns.ClassCode de l'addon : code du jeu, sinon nom enregistré (anglais ou français)
        static readonly string[][] Classes = { new[] { "WARRIOR", "Warrior", "Guerrier", "Guerrière" }, new[] { "PALADIN", "Paladin", "Paladine" }, new[] { "HUNTER", "Hunter", "Chasseur", "Chasseresse" },
            new[] { "ROGUE", "Rogue", "Voleur", "Voleuse" }, new[] { "PRIEST", "Priest", "Prêtre", "Prêtresse" }, new[] { "SHAMAN", "Shaman", "Chaman", "Chamane" }, new[] { "MAGE", "Mage" },
            new[] { "WARLOCK", "Warlock", "Démoniste" }, new[] { "DRUID", "Druid", "Druide", "Druidesse" } };
        public static string ClassCode(Dictionary<string, object> sheet)
        {
            foreach (string k in new string[] { "classFile", "class" }) { string v = Text(sheet, k); if (v != null) foreach (string[] c in Classes) if (Array.IndexOf(c, v) >= 0) return c[0]; }
            return null;
        }

        static string Check(string line, ExportLine e)
        {
            if (line.Length > MaxLine) return "long";
            if (line.IndexOf('\n') >= 0 || line.IndexOf('\r') >= 0 || string.IsNullOrEmpty(e.Name) || e.Level < 1) return "format";
            int c = line.LastIndexOf(";c=", StringComparison.Ordinal);
            if (c < Prefix.Length) return "format";
            if (Checksum(line.Substring(Prefix.Length, c - Prefix.Length)) != line.Substring(c + 3)) return "checksum";
            return e.Level < MinLevel ? "level" : null;
        }

        // même calcul que l'addon (Hiscores.lua) et le serveur : octets UTF-8, modulo 2^32
        public static string Checksum(string body)
        {
            uint h = 5381;
            foreach (byte b in Encoding.UTF8.GetBytes(body)) h = unchecked(h * 33 + b);
            return h.ToString("x8", CultureInfo.InvariantCulture);
        }

        // contenu utile : sans l'heure d'export (t=) ni la somme de contrôle qui en dépend ; deux exports sans progrès sont la même ligne
        public static string UsefulHash(string line)
        {
            StringBuilder b = new StringBuilder(line.Length);
            foreach (string part in line.Split(';'))
                if (!part.StartsWith("t=", StringComparison.Ordinal) && !part.StartsWith("c=", StringComparison.Ordinal)) b.Append(part).Append(';');
            return Settings.Hash(b.ToString());
        }

        public static string Field(string line, string key)
        {
            foreach (string part in line.Substring(Prefix.Length).Split(';'))
                if (part.StartsWith(key + "=", StringComparison.Ordinal)) return part.Substring(key.Length + 1);
            return null;
        }

        static string Text(Dictionary<string, object> t, string k) { object v; return t.TryGetValue(k, out v) ? v as string : null; }
    }
}
