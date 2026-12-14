# Mesure l'appli au repos (faux serveur, vrai Dropamine.lua de ce PC, aucun personnage partage) : memoire, processeur, envois.
#   powershell -ExecutionPolicy Bypass -File client\test\mesure.ps1 [-Secondes 90]
param([int]$Secondes = 90)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
Add-Type 'using System; using System.Runtime.InteropServices; public static class Win { [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l); }'
$exe = Join-Path $PSScriptRoot '..\dist\DropamineClient.exe'; $data = Join-Path $env:TEMP ('dropamine-client-mesure-' + $PID)
New-Item -ItemType Directory $data | Out-Null
$key = [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes('cle-de-mesure'), [Text.Encoding]::UTF8.GetBytes('Dropamine Client v1'), 'CurrentUser'))
[IO.File]::WriteAllText("$data\settings.json", "{`"lang`":`"fr`",`"consent`":true,`"trayTold`":true,`"battletag`":`"Essai#1234`",`"key`":`"$key`"}")
$log = "$data\serveur.log"
$srv = Start-Process node -ArgumentList "`"$PSScriptRoot\fake-server.mjs`"", '8787' -PassThru -WindowStyle Hidden -RedirectStandardOutput $log
$arg = '--test-api=http://127.0.0.1:8787', "--test-data=`"$data`""
function Show($what, $p, $s) {
  $p.Refresh(); $c = $p.TotalProcessorTime.TotalMilliseconds; Start-Sleep $s; $p.Refresh()
  '{0} : memoire {1:n1} Mo (privee {2:n1} Mo), processeur {3:n3} % d''un coeur sur {4} s, {5} fils' -f $what, ($p.WorkingSet64 / 1MB), ($p.PrivateMemorySize64 / 1MB), (($p.TotalProcessorTime.TotalMilliseconds - $c) / $s / 10), $s, $p.Threads.Count
}
$p = $null
try {
  $p = Start-Process $exe -ArgumentList ($arg + '--tray') -PassThru; Start-Sleep 15
  Show 'pres de l''horloge' $p $Secondes
  $q = Start-Process $exe -ArgumentList $arg -PassThru; $q.WaitForExit(10000) | Out-Null   # 2e lancement : montre la premiere
  Start-Sleep 3; $p.Refresh()
  'deuxieme lancement termine : {0} ; fenetre montree : {1}' -f $q.HasExited, ($p.MainWindowHandle -ne 0)
  Show 'fenetre ouverte' $p 30
  [Win]::PostMessage($p.MainWindowHandle, 0x112, [IntPtr]0xF060, 0) | Out-Null; Start-Sleep 3; $p.Refresh()
  'fermeture de la fenetre : appli toujours la : {0}, fenetre cachee : {1}' -f (-not $p.HasExited), ($p.MainWindowHandle -eq 0)
  Show 'refermee' $p 30
  'requetes recues par le faux serveur : ' + @(Get-Content $log | Select-String '/client/').Count
} finally {
  if ($p -and -not $p.HasExited) { $p.Kill(); $p.WaitForExit() }
  if (-not $srv.HasExited) { $srv.Kill(); $srv.WaitForExit() }
  Remove-Item -Recurse -Force $data -Confirm:$false
}
