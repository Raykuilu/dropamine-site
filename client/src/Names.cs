// Nom complet et adresse de la fiche d'un personnage, lus sur dropamine.app (lectures publiques, les mêmes que le site).
using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace DropamineClient
{
    public static class Names
    {
        static readonly Regex Shape = new Regex("^[a-z]{2}/[\\p{L}\\p{N}-]{2,60}$");
        static readonly string[] ClassId = { "", "WARRIOR", "PALADIN", "HUNTER", "ROGUE", "PRIEST", "", "SHAMAN", "MAGE", "WARLOCK", "", "DRUID" };
        public static string Good(string key) { return key != null && Shape.IsMatch(key) ? key : null; }
        public static bool Mine(string full, string first) { return full != null && (full.StartsWith(first + " ", StringComparison.OrdinalIgnoreCase) || string.Equals(full, first, StringComparison.OrdinalIgnoreCase)); }

        // renvoie la clé de sa fiche, et son nom complet ; null : inconnu
        public static string Ask(Api api, CharView c, out string full)
        {
            full = null; string key = c.Key ?? Search(api, c); if (key == null) return null;
            Reply r = api.Sheet(key); string a = r.Body.Str("name"), b = r.Body.Str("surname"); if (r.Status != 200 || r.Body.Str("key") != key || string.IsNullOrEmpty(a) || a.Length > 40 || b != null && b.Length > 40) return null;
            full = string.IsNullOrEmpty(b) ? a : a + " " + b; if (Mine(full, c.Name)) return key; full = null; return null;
        }
        // envoyé par une version qui ne gardait pas sa fiche : même prénom, même classe et même guilde (sans guilde : à 3 niveaux près),
        // et un seul résultat dans une liste complète, sinon on ne devine pas
        static string Search(Api api, CharView c)
        {
            if (c.Class == null) return null; bool alone = string.IsNullOrEmpty(c.Guild);
            string reg = string.IsNullOrEmpty(c.Region) ? "eu" : c.Region, found = null; List<object> l = api.Find(reg, c.Name).Body.List("results"); if (l == null || l.Count >= 20) return null;
            foreach (object x in l)
            {
                JsonObject o = x as JsonObject; int id = o == null ? 0 : (int)o.Num("classId", 0);
                if (id < 1 || id >= ClassId.Length || ClassId[id] != c.Class || o.Str("region") != reg || !string.Equals(o.Str("name"), c.Name, StringComparison.OrdinalIgnoreCase) || !string.Equals(o.Str("guild") ?? "", c.Guild ?? "", StringComparison.OrdinalIgnoreCase) || alone && Math.Abs(o.Num("level", 0) - c.Level) > 3) continue;
                if (found != null) return null; found = Good(o.Str("key"));
            }
            return found;
        }
    }
}
