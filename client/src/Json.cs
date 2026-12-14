// JSON minimal (objets, listes, chaînes, nombres, booléens) : évite de charger System.Web dans un petit programme résident.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace DropamineClient
{
    public class JsonObject : Dictionary<string, object>
    {
        public string Str(string k) { object v; return TryGetValue(k, out v) ? v as string : null; }
        public bool Bool(string k) { object v; return TryGetValue(k, out v) && v is bool && (bool)v; }
        public double Num(string k, double def) { object v; return TryGetValue(k, out v) && v is double ? (double)v : def; }
        public JsonObject Obj(string k) { object v; return TryGetValue(k, out v) ? v as JsonObject : null; }
        public List<object> List(string k) { object v; return TryGetValue(k, out v) ? v as List<object> : null; }
    }

    public static class Json
    {
        public static string Write(object v)
        {
            StringBuilder b = new StringBuilder();
            Put(b, v);
            return b.ToString();
        }

        static void Put(StringBuilder b, object v)
        {
            if (v == null) b.Append("null");
            else if (v is bool) b.Append((bool)v ? "true" : "false");
            else if (v is string) PutStr(b, (string)v);
            else if (v is JsonObject)
            {
                b.Append('{'); bool first = true;
                foreach (KeyValuePair<string, object> kv in (JsonObject)v)
                { if (!first) b.Append(','); first = false; PutStr(b, kv.Key); b.Append(':'); Put(b, kv.Value); }
                b.Append('}');
            }
            else if (v is System.Collections.IEnumerable)
            {
                b.Append('['); bool first = true;
                foreach (object x in (System.Collections.IEnumerable)v) { if (!first) b.Append(','); first = false; Put(b, x); }
                b.Append(']');
            }
            else b.Append(Convert.ToString(v, CultureInfo.InvariantCulture));
        }

        static void PutStr(StringBuilder b, string s)
        {
            b.Append('"');
            foreach (char c in s)
            {
                if (c == '"' || c == '\\') b.Append('\\').Append(c);
                else if (c < 32 || c == 0x2028 || c == 0x2029) b.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                else b.Append(c);
            }
            b.Append('"');
        }

        // objet JSON, ou null si le texte n'en est pas un
        public static JsonObject Parse(string s)
        {
            if (s == null) return null;
            try { int i = 0; object v = Val(s, ref i, 0); Ws(s, ref i); return i == s.Length ? v as JsonObject : null; }
            catch (FormatException) { return null; }
            catch (IndexOutOfRangeException) { return null; }
            catch (ArgumentOutOfRangeException) { return null; }
        }

        static void Ws(string s, ref int i) { while (i < s.Length && (s[i] == ' ' || s[i] == '\t' || s[i] == '\r' || s[i] == '\n' || s[i] == 0xFEFF)) i++; }

        static object Val(string s, ref int i, int depth)
        {
            if (depth > 50) throw new FormatException();
            Ws(s, ref i);
            char c = s[i];
            if (c == '{')
            {
                JsonObject o = new JsonObject(); i++; Ws(s, ref i);
                if (s[i] == '}') { i++; return o; }
                for (; ; )
                {
                    Ws(s, ref i); string k = Str(s, ref i); Ws(s, ref i);
                    if (s[i++] != ':') throw new FormatException();
                    o[k] = Val(s, ref i, depth + 1); Ws(s, ref i);
                    char e = s[i++]; if (e == '}') return o; if (e != ',') throw new FormatException();
                }
            }
            if (c == '[')
            {
                List<object> l = new List<object>(); i++; Ws(s, ref i);
                if (s[i] == ']') { i++; return l; }
                for (; ; )
                {
                    l.Add(Val(s, ref i, depth + 1)); Ws(s, ref i);
                    char e = s[i++]; if (e == ']') return l; if (e != ',') throw new FormatException();
                }
            }
            if (c == '"') return Str(s, ref i);
            if (string.CompareOrdinal(s, i, "true", 0, 4) == 0) { i += 4; return true; }
            if (string.CompareOrdinal(s, i, "false", 0, 5) == 0) { i += 5; return false; }
            if (string.CompareOrdinal(s, i, "null", 0, 4) == 0) { i += 4; return null; }
            int a = i; while (i < s.Length && "+-.eE0123456789".IndexOf(s[i]) >= 0) i++;
            double d;
            if (!double.TryParse(s.Substring(a, i - a), NumberStyles.Float, CultureInfo.InvariantCulture, out d)) throw new FormatException();
            return d;
        }

        static string Str(string s, ref int i)
        {
            if (s[i++] != '"') throw new FormatException();
            StringBuilder b = new StringBuilder();
            for (; ; )
            {
                char c = s[i++];
                if (c == '"') return b.ToString();
                if (c != '\\') { b.Append(c); continue; }
                c = s[i++];
                if (c == 'n') b.Append('\n');
                else if (c == 't') b.Append('\t');
                else if (c == 'r') b.Append('\r');
                else if (c == 'b') b.Append('\b');
                else if (c == 'f') b.Append('\f');
                else if (c == 'u') { b.Append((char)int.Parse(s.Substring(i, 4), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture)); i += 4; }
                else b.Append(c);
            }
        }
    }
}
