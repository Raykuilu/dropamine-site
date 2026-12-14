# Fabrique client\dist\Dropamine.msix a partir du meme DropamineClient.exe, avec l'API de Windows (AppxPackaging.dll) : sans SDK,
# sans telechargement. Le paquet n'est pas signe : c'est le Microsoft Store qui signe.
#   powershell -ExecutionPolicy Bypass -File client\build.ps1 ; powershell -ExecutionPolicy Bypass -File client\store\pack.ps1
# Version : le Store refuse un numero qui commence par 0. Appli 0.1.0 -> paquet 1.1.0.0 (premier nombre + 1, dernier toujours 0).
$ErrorActionPreference = 'Stop'
$client = Split-Path $PSScriptRoot; $repo = Split-Path $client; $dist = Join-Path $client 'dist'; $exe = Join-Path $dist 'DropamineClient.exe'
$lay = Join-Path $dist 'obj\msix'; New-Item -ItemType Directory -Force "$lay\Assets" | Out-Null
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.IO; using System.Runtime.InteropServices; using System.Runtime.InteropServices.ComTypes;
public static class Msix {
  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateStreamOnFileEx(string f, uint mode, uint attr, bool create, IntPtr t, out IStream s);
  [DllImport("urlmon.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void CreateUri(string u, uint flags, IntPtr r, out IntPtr uri);
  [StructLayout(LayoutKind.Sequential)] struct PackageSettings { public int ForceZip32; public IntPtr HashMethod; }
  [ComImport, Guid("5842a140-ff9f-4166-8f5c-62f5b7b0c781")] class Factory { }
  [ComImport, Guid("beb94909-e451-438b-b5a7-d79e767b75d8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IFactory {
    IWriter CreatePackageWriter(IStream s, ref PackageSettings p); IReader CreatePackageReader(IStream s); }
  [ComImport, Guid("9099e33b-246f-41e4-881a-008eb613f858"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IWriter {
    void AddPayloadFile([MarshalAs(UnmanagedType.LPWStr)] string name, [MarshalAs(UnmanagedType.LPWStr)] string type, int compression, IStream s); void Close(IStream manifest); }
  [ComImport, Guid("b5c49650-99bc-481c-9a34-3d53a4106708"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IReader {
    [return: MarshalAs(UnmanagedType.IUnknown)] object GetBlockMap(); [return: MarshalAs(UnmanagedType.IUnknown)] object GetFootprintFile(int t);
    [return: MarshalAs(UnmanagedType.IUnknown)] object GetPayloadFile([MarshalAs(UnmanagedType.LPWStr)] string n); [return: MarshalAs(UnmanagedType.IUnknown)] object GetPayloadFiles(); IManifest GetManifest(); }
  [ComImport, Guid("4e1bd148-55a0-4480-a3d1-15544710637c"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IManifest { IId GetPackageId(); }
  [ComImport, Guid("283ce2d7-7153-4a91-9649-7a0f7240945f"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IId {
    [return: MarshalAs(UnmanagedType.LPWStr)] string GetName(); int GetArchitecture(); [return: MarshalAs(UnmanagedType.LPWStr)] string GetPublisher(); ulong GetVersion();
    [return: MarshalAs(UnmanagedType.LPWStr)] string GetResourceId(); int ComparePublisher([MarshalAs(UnmanagedType.LPWStr)] string o);
    [return: MarshalAs(UnmanagedType.LPWStr)] string GetPackageFullName(); [return: MarshalAs(UnmanagedType.LPWStr)] string GetPackageFamilyName(); }
  static IStream Open(string f, bool write) { IStream s; SHCreateStreamOnFileEx(f, write ? 0x1011u : 0x20u, 0x80, write, IntPtr.Zero, out s); return s; }
  // files : nom dans le paquet, fichier, type MIME
  public static void Pack(string target, string manifest, string[][] files) {
    IFactory f = (IFactory)new Factory(); PackageSettings p = new PackageSettings(); CreateUri("http://www.w3.org/2001/04/xmlenc#sha256", 1, IntPtr.Zero, out p.HashMethod);
    IStream o = Open(target, true);
    try { IWriter w = f.CreatePackageWriter(o, ref p); foreach (string[] x in files) w.AddPayloadFile(x[0], x[2], x[2] == "image/png" ? 0 : 1, Open(x[1], false)); w.Close(Open(manifest, false)); Marshal.FinalReleaseComObject(w); o.Commit(0); }
    finally { Marshal.FinalReleaseComObject(o); Marshal.Release(p.HashMethod); GC.Collect(); GC.WaitForPendingFinalizers(); } }
  // relu par Windows : nom complet et famille
  public static string[] Read(string msix) {
    IFactory f = (IFactory)new Factory(); IStream s = Open(msix, false);
    try { IId i = f.CreatePackageReader(s).GetManifest().GetPackageId(); return new string[] { i.GetPackageFullName(), i.GetPackageFamilyName(), i.GetPublisher() }; }
    finally { Marshal.FinalReleaseComObject(s); GC.Collect(); GC.WaitForPendingFinalizers(); } }
}
'@

# images : la goutte detouree, centree. Sans resources.pri, Windows ne connait qu'une taille par image : la taille exacte demandee.
$src = [Drawing.Image]::FromFile("$repo\site\Dropamine-Logo.png")
function Save-Logo($name, $w, $h, $part) {
  $b = New-Object Drawing.Bitmap($w, $h); $g = [Drawing.Graphics]::FromImage($b); $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
  $s = [int]([Math]::Min($w, $h) * $part); $g.DrawImage($src, (New-Object Drawing.Rectangle([int](($w - $s) / 2), [int](($h - $s) / 2), $s, $s)))
  $g.Dispose(); $b.Save("$lay\Assets\$name.png", [Drawing.Imaging.ImageFormat]::Png); $b.Dispose()
}
Save-Logo 'StoreLogo' 50 50 1; Save-Logo 'Square44x44Logo' 44 44 1; Save-Logo 'Square71x71Logo' 71 71 0.8
Save-Logo 'Square150x150Logo' 150 150 0.66; Save-Logo 'Wide310x150Logo' 310 150 0.66; Save-Logo 'Square310x310Logo' 310 310 0.66
$src.Dispose()

$v = (Get-Item $exe).VersionInfo
$version = '{0}.{1}.{2}.0' -f ($v.FileMajorPart + 1), $v.FileMinorPart, $v.FileBuildPart
$manifest = "$lay\AppxManifest.xml"
[IO.File]::WriteAllText($manifest, [IO.File]::ReadAllText("$PSScriptRoot\AppxManifest.xml").Replace('{VERSION}"', "$version`""), (New-Object Text.UTF8Encoding($false)))
$files = @(, [string[]]('DropamineClient.exe', $exe, 'application/x-msdownload'))
foreach ($i in Get-ChildItem "$lay\Assets\*.png") { $files += , [string[]]("Assets\$($i.Name)", $i.FullName, 'image/png') }
$msix = Join-Path $dist 'Dropamine.msix'
[Msix]::Pack($msix, $manifest, [string[][]]$files)
$id = [Msix]::Read($msix)
if ($id[1] -ne 'Raykuilu.Dropamine_e4xa5b7dwpcdr') { throw "famille inattendue : $($id[1])" }   # calculee par Windows a partir du nom et de l'editeur
'{0}  {1} octets  sha256 {2}' -f $msix, (Get-Item $msix).Length, (Get-FileHash $msix -Algorithm SHA256).Hash.ToLower()
'paquet {0} ; famille {1} ; non signe' -f $id[0], $id[1]
