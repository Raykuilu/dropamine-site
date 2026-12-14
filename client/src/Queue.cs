// File d'envoi commune : une ligne par personnage coché, la plus récente remplace l'ancienne. Gardée dans queue.json, à côté des
// réglages : un redémarrage ou une panne ne perd rien. Accès sous le verrou du moteur.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace DropamineClient
{
    public class QueueItem { public string Id, Name, Line, Hash; public long At; public DateTime Due; }   // At : heure d'export ; Due : pas avant (UTC)

    public class SendQueue
    {
        readonly string file; readonly bool keep;   // keep : gardée sur le disque ; faux en mode essai
        readonly Dictionary<string, QueueItem> items = new Dictionary<string, QueueItem>();
        bool changed;

        public SendQueue(string dir) : this(dir, true) { }
        public SendQueue(string dir, bool onDisk)
        {
            file = Path.Combine(dir, "queue.json"); keep = onDisk; if (!keep) return;
            JsonObject o = null;
            try { if (File.Exists(file)) o = Json.Parse(File.ReadAllText(file, Encoding.UTF8)); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            if (o == null) return;
            foreach (KeyValuePair<string, object> kv in o)
            {
                JsonObject v = kv.Value as JsonObject; string line = v == null ? null : v.Str("line");
                if (line == null || !line.StartsWith(Exports.Prefix, StringComparison.Ordinal)) continue;
                QueueItem q = new QueueItem(); q.Id = kv.Key; q.Name = v.Str("name"); q.Line = line; q.Hash = Exports.UsefulHash(line);
                q.At = (long)v.Num("at", 0); q.Due = Settings.Date(v.Num("due", 0)); items[q.Id] = q;
            }
        }

        public List<QueueItem> All { get { return new List<QueueItem>(items.Values); } }
        public QueueItem Get(string id) { QueueItem q; return items.TryGetValue(id, out q) ? q : null; }

        public void Put(ExportLine e, DateTime due)
        {
            QueueItem q = Get(e.Id);
            if (q != null && (q.Hash == e.Hash || q.At > e.At)) return;
            if (q == null) { q = new QueueItem(); q.Id = e.Id; q.Due = due; items[e.Id] = q; }   // remplacée : l'heure prévue ne recule pas
            q.Name = e.Name; q.Line = e.Line; q.Hash = e.Hash; q.At = e.At; changed = true;
        }
        public void Remove(string id) { if (items.Remove(id)) changed = true; }
        public void Clear() { if (items.Count > 0) { items.Clear(); changed = true; } }
        public void Now() { foreach (QueueItem q in items.Values) q.Due = DateTime.MinValue; }

        public void Save()
        {
            if (!changed || !keep) return;
            changed = false;
            JsonObject o = new JsonObject();
            foreach (QueueItem q in items.Values)
            { JsonObject v = new JsonObject(); v["name"] = q.Name; v["line"] = q.Line; v["at"] = q.At; v["due"] = Settings.Secs(q.Due); o[q.Id] = v; }
            Settings.WriteWhole(file, Json.Write(o));
        }
    }
}
