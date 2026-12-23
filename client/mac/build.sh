#!/bin/bash
# Construit « Dropamine Client.app » (Apple Silicon et Intel) et le DMG d'essai, sur un Mac ou un runner macOS.
# Signature « ad hoc » : gratuite, sans compte Apple, obligatoire sur les puces M ; Gatekeeper avertit quand même à la première ouverture.
#   bash client/mac/build.sh <dossier de sortie>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; repo="$(cd "$here/../.." && pwd)"; out="$(mkdir -p "$1" && cd "$1" && pwd)"
version=0.3.1
for arch in arm64 x64; do
  dotnet publish "$here/DropamineClient.Mac.csproj" -c Release -r "osx-$arch" --self-contained true -o "$out/pub-$arch" --nologo -v quiet -p:DebugType=none
done

app="$out/dmg/Dropamine Client.app"; rm -rf "$out/dmg"; mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
# deux programmes complets (un par processeur) et un lanceur universel qui choisit le bon
cp -R "$out/pub-arm64" "$app/Contents/MacOS/arm64"
cp -R "$out/pub-x64" "$app/Contents/MacOS/x64"
cat > "$out/lanceur.c" <<'EOF'
#include <mach-o/dyld.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
int main(int argc, char **argv) {
  char path[PATH_MAX], real[PATH_MAX]; uint32_t n = sizeof path;
  if (_NSGetExecutablePath(path, &n) != 0 || !realpath(path, real)) return 1;
  char *slash = strrchr(real, '/'); if (!slash) return 1; *slash = 0;
#if defined(__arm64__)
  const char *arch = "arm64";
#else
  const char *arch = "x64";
#endif
  char exe[PATH_MAX]; snprintf(exe, sizeof exe, "%s/%s/DropamineClient", real, arch);
  argv[0] = exe; execv(exe, argv); perror("Dropamine"); return 1;
}
EOF
clang -arch arm64 -arch x86_64 -mmacosx-version-min=11.0 -O2 "$out/lanceur.c" -o "$app/Contents/MacOS/Dropamine"

# icône : la goutte du site
set_="$out/app.iconset"; mkdir -p "$set_"
for s in 16 32 128 256 512; do
  sips -z $s $s "$repo/site/Dropamine-Logo.png" --out "$set_/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$repo/site/Dropamine-Logo.png" --out "$set_/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$set_" -o "$app/Contents/Resources/app.icns"

cat > "$app/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Dropamine Client</string>
  <key>CFBundleDisplayName</key><string>Dropamine Client</string>
  <key>CFBundleIdentifier</key><string>app.dropamine.client</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>Dropamine</string>
  <key>CFBundleIconFile</key><string>app.icns</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>Copyright (c) 2026 Raykuilu, MIT</string>
</dict></plist>
EOF

# signature ad hoc : chaque binaire d'abord, puis l'application entière
find "$app/Contents/MacOS" -type f \( -name '*.dylib' -o -name '*.dll' -o -name DropamineClient -o -name createdump \) -print0 | xargs -0 -n1 codesign --force --sign - >/dev/null 2>&1 || true
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"

cp "$here/LISEZ-MOI.txt" "$out/dmg/LISEZ-MOI (ouvrir d'abord).txt"
ln -s /Applications "$out/dmg/Applications"
rm -f "$out/Dropamine-Client-$version-essai.dmg"
hdiutil create -volname "Dropamine Client" -srcfolder "$out/dmg" -ov -format UDZO "$out/Dropamine-Client-$version-essai.dmg" >/dev/null
hdiutil verify "$out/Dropamine-Client-$version-essai.dmg" >/dev/null
shasum -a 256 "$out/Dropamine-Client-$version-essai.dmg"
ls -l "$out/Dropamine-Client-$version-essai.dmg"
