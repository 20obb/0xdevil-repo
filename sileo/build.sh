#!/bin/bash
# With Theos on a Mac (the workflow "Sileo" has one): builds the tweaks in this folder and writes the Sileo source into jinsb-source/web,
# which "jinsb.pl publish" puts beside the JinSB source. One address serves both. Linux compiles too, but only arm64e of the old
# kind, which SpringBoard has not taken since iOS 14.5: the check below then ends the build.
set -euo pipefail; cd "$(dirname "$0")"; out=$PWD/../jinsb-source/web; rm -rf "$out/debs"; mkdir -p "$out/debs"       # (only what is built now is offered)
for t in */Makefile; do t=$(dirname "$t"); w=/tmp/sileo-$t; rm -rf "$w"; mkdir -p "$w/sileo" "$w/jinsb-source"; cp -r "$t" "$w/sileo/"; cp -r ../jinsb-source/tweaks "$w/jinsb-source/"   # (Windows drives keep no Unix permissions)
 (cd "$w/sileo/$t"; chmod -R u=rwX,go=rX .; "${MAKE:-make}" clean package FINALPACKAGE=1
  dpkg-deb -c packages/*.deb | grep "^-rwsr-xr-x .*appdataplus-root" || { echo "the root helper is not setuid"; exit 1; }
  for d in packages/*.deb; do rm -rf un; dpkg-deb -x "$d" un; find un -type f \( -name '*.dylib' -o -path '*.bundle/*Prefs' \) -print0 | xargs -0 perl -e '
   for my $f (@ARGV) { open my $h, "<:raw", $f or die "$f: $!\n"; read $h, my $b, 4096; my ($magic, $n) = unpack "N2", $b; my %sub = map { my ($cpu, $s) = unpack "N2", substr $b, 8 + 20 * $_, 8; ($s => 1) } 0 .. ($magic == 0xcafebabe ? $n : 0) - 1;
    die "$f: arm64e is of the old kind or missing, build on a Mac\n" unless $sub{0x80000002}; die "$f: no arm64\n" unless $sub{0}; print "$f: arm64, arm64e (new kind)\n" }'; done)
 cp "$w/sileo/$t"/packages/*.deb "$out/debs/"; done
cd "$out"; dpkg-scanpackages -m debs > Packages; gzip -9nkf Packages
{ printf 'Origin: 0xdevil repo\nLabel: 0xdevil repo\nSuite: stable\nVersion: 1.0\nCodename: ios\nArchitectures: iphoneos-arm64\nComponents: main\nDescription: Tweaks by 0xdevil\nSHA256:\n'; for f in Packages Packages.gz; do printf ' %s %s %s\n' "$(shasum -a 256 "$f" | cut -d' ' -f1)" "$(wc -c < "$f" | tr -d ' ')" "$f"; done; } > Release
cat Packages; rm Packages       # Sileo takes Packages.gz; on Windows a file "Packages" and the folder "packages" of the JinSB source cannot be together
cp ../icon.png CydiaIcon.png
