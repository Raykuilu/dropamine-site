// Le même exe, installé par le Microsoft Store (paquet MSIX) : dossier de données du paquet, démarrage par startupTask (jamais le
// registre), mises à jour par le Store (jamais de lien vers un .exe). Hors paquet, rien d'ici ne sert.
using System;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.IO;
using Windows.ApplicationModel;
using Windows.ApplicationModel.Activation;
using Windows.Foundation;

namespace DropamineClient
{
    public static class Package
    {
        public const string StoreLink = "ms-windows-store://pdp/?productid=9NLKQJGM3BM2";
        public const string TaskId = "DropamineClient";   // le même dans store/AppxManifest.xml

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetCurrentPackageFamilyName(ref int length, StringBuilder name);

        public static readonly string Family = Find();
        public static bool Pretend;   // essais seulement : montre les textes de la version Store
        public static bool Store { get { return Family != null || Pretend; } }

        static string Find()
        {
            try
            {
                int n = 256; StringBuilder b = new StringBuilder(n);
                return GetCurrentPackageFamilyName(ref n, b) == 0 && b.Length > 0 ? b.ToString() : null;   // 15700 : pas de paquet
            }
            catch (EntryPointNotFoundException) { return null; }
        }

        // supprimé par Windows avec l'appli
        public static string DataDir()
        {
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Packages", Family, "LocalState");
        }

        // ---------- démarrage avec Windows. Windows garde le dernier mot : coupé dans ses réglages, l'appli ne peut pas le rallumer.
        static volatile bool on;
        public static bool StartupOn { get { return on; } }

        public static void ReadStartup() { Run(delegate { on = IsOn(Task().State); }, null); }
        // done(vrai) : Windows a refusé
        public static void SetStartup(bool want, Action<bool> done)
        {
            bool no = false; on = want;
            Run(delegate
            {
                StartupTask t = Task();
                if (want) Wait(t.RequestEnableAsync()); else t.Disable();
                on = IsOn(Task().State); no = want && !on;
            }, delegate(bool failed) { if (failed) on = !want; done(no || (failed && want)); });
        }

        static bool IsOn(StartupTaskState s) { return s == StartupTaskState.Enabled || (int)s == 4; }   // 4 : imposé par l'entreprise
        [MethodImpl(MethodImplOptions.NoInlining)] static StartupTask Task() { return Wait(StartupTask.GetAsync(TaskId)); }
        static T Wait<T>(IAsyncOperation<T> o)   // le compilateur de Windows ne sait pas relier AsTask()
        {
            for (int i = 0; o.Status == AsyncStatus.Started; i++) { if (i > 1500) throw new TimeoutException(); Thread.Sleep(20); }
            return o.GetResults();
        }

        // hors du fil de la fenêtre : ces appels attendent Windows
        static void Run(Action a, Action<bool> done)
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                bool failed = false;
                try { a(); }
                catch (Exception) { failed = true; }
                if (done != null) done(failed);
            });
        }

        // lancée par Windows à l'ouverture de session (l'équivalent de --tray)
        public static bool ByStartup()
        {
            if (Family == null) return false;
            try { return StartupKind(); }
            catch (Exception) { return false; }
        }
        [MethodImpl(MethodImplOptions.NoInlining)] static bool StartupKind()
        {
            IActivatedEventArgs a = AppInstance.GetActivatedEventArgs();
            return a != null && a.Kind == ActivationKind.StartupTask;
        }

        // essais : les types de Windows se chargent-ils ? Hors paquet, Windows doit répondre par une erreur, pas un type manquant.
        public static string Probe()
        {
            try { Task(); return "aucune erreur"; }
            catch (Exception e) { return e.GetType().Name + " 0x" + e.HResult.ToString("x8"); }
        }
    }
}
