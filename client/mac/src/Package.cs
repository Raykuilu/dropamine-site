// Pas de Microsoft Store sur Mac : les mêmes noms que ../src/Package.cs, toujours « hors paquet ».
using System;

namespace DropamineClient
{
    public static class Package
    {
        public const string StoreLink = Program.Download;
        public static string Family { get { return null; } }
        public static bool Store { get { return false; } }
        public static string DataDir() { return null; }
        public static bool StartupOn { get { return false; } }
        public static void SetStartup(bool want, Action<bool> done) { done(true); }
    }
}
