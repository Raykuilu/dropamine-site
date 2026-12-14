# Compile DropamineClient.exe avec le compilateur C# 5 livré avec Windows : rien à installer, rien à télécharger.
#   powershell -ExecutionPolicy Bypass -File client\build.ps1          -> client\dist\DropamineClient.exe
#   ... -Test                                                          -> compile aussi client\dist\tests.exe et le lance
param([switch]$Test)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot; $repo = Split-Path $root; $dist = Join-Path $root 'dist'; $obj = Join-Path $dist 'obj'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
New-Item -ItemType Directory -Force $obj | Out-Null
Add-Type -AssemblyName System.Drawing

# polices compressées (dans l'exe)
function Compress-File($from, $to) {
  $b = [IO.File]::ReadAllBytes($from); $o = [IO.File]::Create($to)
  $z = New-Object IO.Compression.GZipStream($o, [IO.Compression.CompressionLevel]::Optimal); $z.Write($b, 0, $b.Length); $z.Dispose(); $o.Dispose()
}
$fonts = Join-Path $repo 'server\vendor\fonts'
Compress-File "$fonts\CormorantSC-SemiBold.ttf" "$obj\caps.ttf.gz"
Compress-File "$fonts\CormorantGaramond-Bold.ttf" "$obj\head.ttf.gz"

# icône : la goutte du site, en plusieurs tailles (images PNG dans un .ico)
$src = [Drawing.Image]::FromFile("$repo\site\icons\icon-512.png")
$sizes = 16, 20, 24, 32, 48, 64, 256; $imgs = @()
foreach ($s in $sizes) {
  $bmp = New-Object Drawing.Bitmap($s, $s); $g = [Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
  $g.DrawImage($src, (New-Object Drawing.Rectangle(0, 0, $s, $s))); $g.Dispose()
  $m = New-Object IO.MemoryStream; $bmp.Save($m, [Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose(); $imgs += , $m.ToArray()
}
$src.Dispose()
# goutte détourée de l'en-tête
$src = [Drawing.Image]::FromFile("$repo\site\Dropamine-Logo.png")
$bmp = New-Object Drawing.Bitmap(160, 160); $g = [Drawing.Graphics]::FromImage($bmp); $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
$g.DrawImage($src, (New-Object Drawing.Rectangle(0, 0, 160, 160))); $g.Dispose(); $src.Dispose(); $bmp.Save("$obj\drop.png", [Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
$ico = New-Object IO.BinaryWriter([IO.File]::Create("$obj\app.ico"))
$ico.Write([uint16]0); $ico.Write([uint16]1); $ico.Write([uint16]$sizes.Count); $at = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $d = if ($sizes[$i] -eq 256) { 0 } else { $sizes[$i] }
  $ico.Write([byte]$d); $ico.Write([byte]$d); $ico.Write([uint16]0); $ico.Write([uint16]1); $ico.Write([uint16]32); $ico.Write([uint32]$imgs[$i].Length); $ico.Write([uint32]$at); $at += $imgs[$i].Length
}
foreach ($b in $imgs) { $ico.Write($b) }
$ico.Close()

$common = @('/nologo', '/codepage:65001', '/optimize+', '/warn:4', '/warnaserror+', '/platform:anycpu', '/utf8output',
  '/r:System.dll', '/r:System.Core.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll', '/r:System.Security.dll', '/r:System.IO.Compression.dll',
  # types de Windows 10 (version Store) : fournis par Windows
  '/r:System.Runtime.dll', '/r:System.Runtime.WindowsRuntime.dll', '/r:System.Threading.Tasks.dll', "/r:$env:WINDIR\System32\WinMetadata\Windows.ApplicationModel.winmd", "/r:$env:WINDIR\System32\WinMetadata\Windows.Foundation.winmd",
  "/res:$obj\caps.ttf.gz,caps.ttf.gz", "/res:$obj\head.ttf.gz,head.ttf.gz", "/res:$obj\app.ico,app.ico", "/res:$obj\drop.png,drop.png",
  "/res:$repo\LICENSE,LICENSE", "/res:$fonts\OFL.txt,OFL.txt", "/win32icon:$obj\app.ico", "/win32manifest:$root\app.manifest")
$exe = Join-Path $dist 'DropamineClient.exe'
& $csc @common /target:winexe "/out:$exe" "$root\src\*.cs"
if ($LASTEXITCODE) { throw 'compilation' }
'{0}  {1} octets  sha256 {2}' -f $exe, (Get-Item $exe).Length, (Get-FileHash $exe -Algorithm SHA256).Hash.ToLower()

if ($Test) {
  & $csc @common /target:exe /main:DropamineClient.Tests "/out:$dist\tests.exe" "$root\src\*.cs" "$root\test\Tests.cs"
  if ($LASTEXITCODE) { throw 'compilation des essais' }
  node "$root\test\run.mjs" "$dist\tests.exe"
  if ($LASTEXITCODE) { throw 'essais' }
}
