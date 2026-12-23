// La clé du compte est rangée dans le Trousseau de macOS (jamais en clair dans un fichier) ; le démarrage avec la session est
// un LaunchAgent de l'utilisateur. La clé passe à « security » par son entrée, jamais par la ligne de commande.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Security;
using System.Security.Cryptography;
using System.Text;

namespace DropamineClient
{
    public static class Secrets
    {
        const string Kept = "trousseau", Label = "app.dropamine.client";
        static readonly Dictionary<string, string> cache = new Dictionary<string, string>();   // dernière clé lue ou écrite

        static string Service(bool test) { return test ? "Dropamine Client (essai)" : "Dropamine Client"; }
        static string Account(string dir, bool test)
        {
            if (!test) return "cle";
            using (SHA256 h = SHA256.Create()) return "cle-" + Convert.ToHexString(h.ComputeHash(Encoding.UTF8.GetBytes(dir))).Substring(0, 12);
        }

        // ce qui va dans settings.json : une marque, jamais la clé
        public static string Protect(string dir, bool test, string token)
        {
            string a = Account(dir, test), old;
            lock (cache)
            {
                cache.TryGetValue(a, out old);
                if (string.IsNullOrEmpty(token))
                {
                    if (old != null) { Run("delete-generic-password -s \"" + Service(test) + "\" -a \"" + a + "\"", out _); cache.Remove(a); }
                    return null;
                }
                if (token == old) return Kept;
                if (token.IndexOfAny(new[] { '"', '\\', '\r', '\n', ' ' }) >= 0) return null;
                if (!Run("add-generic-password -U -s \"" + Service(test) + "\" -a \"" + a + "\" -w \"" + token + "\"", out _)) return null;
                if (!Run("find-generic-password -s \"" + Service(test) + "\" -a \"" + a + "\" -w", out string back) || back.Trim() != token) return null;
                cache[a] = token; return Kept;
            }
        }
        public static string Unprotect(string dir, bool test, string mark)
        {
            if (mark != Kept) return null;
            string a = Account(dir, test);
            lock (cache)
            {
                if (!Run("find-generic-password -s \"" + Service(test) + "\" -a \"" + a + "\" -w", out string v)) return null;
                v = v.Trim(); if (v.Length == 0) return null;
                return cache[a] = v;
            }
        }

        static bool Run(string command, out string output)
        {
            output = "";
            try
            {
                var p = new ProcessStartInfo("/usr/bin/security", "-i") { UseShellExecute = false, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true };
                using (var x = Process.Start(p))
                {
                    x.StandardInput.Write(command + "\n"); x.StandardInput.Close();
                    var o = x.StandardOutput.ReadToEndAsync(); var e = x.StandardError.ReadToEndAsync();
                    if (!x.WaitForExit(15000)) { x.Kill(); return false; }
                    output = o.Result; return x.ExitCode == 0 && e.Result.IndexOf("SecKeychain", StringComparison.Ordinal) < 0;
                }
            }
            catch (Win32Exception) { return false; }
            catch (IOException) { return false; }
        }

        // ---------- démarrage avec la session
        static string Plist { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Library", "LaunchAgents", Label + ".plist"); } }
        public static bool Autostart
        {
            get { return File.Exists(Plist); }
            set
            {
                try
                {
                    if (!value) { File.Delete(Plist); return; }
                    string x = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n"
                        + "<plist version=\"1.0\"><dict><key>Label</key><string>" + Label + "</string><key>ProgramArguments</key><array><string>"
                        + SecurityElement.Escape(Environment.ProcessPath) + "</string><string>--tray</string></array><key>RunAtLoad</key><true/></dict></plist>\n";
                    Directory.CreateDirectory(Path.GetDirectoryName(Plist));
                    File.WriteAllText(Plist, x, new UTF8Encoding(false));
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
    }
}
