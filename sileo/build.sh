#!/bin/bash
# In Linux or WSL with Theos: builds the tweaks in this folder and writes the Sileo source into jinsb-source/web, which
# "jinsb.pl publish" puts beside the JinSB source. One address serves both.
set -euo pipefail; cd "$(dirname "$0")"; out=../jinsb-source/web; mkdir -p "$out/debs"
for t in */Makefile; do t=$(dirname "$t"); rm -rf "/tmp/sileo-$t"; mkdir -p "/tmp/sileo-$t/sileo" "/tmp/sileo-$t/jinsb-source"; cp -r "$t" "/tmp/sileo-$t/sileo/"; cp -r ../jinsb-source/tweaks "/tmp/sileo-$t/jinsb-source/"   # (Windows drives keep no Unix permissions)
 (cd "/tmp/sileo-$t/sileo/$t"; chmod -R u=rwX,go=rX .; make clean package FINALPACKAGE=1); cp "/tmp/sileo-$t/sileo/$t"/packages/*.deb "$out/debs/"; done
cd "$out"; dpkg-scanpackages -m debs > Packages; gzip -9nkf Packages
{ printf 'Origin: 0xdevil repo\nLabel: 0xdevil repo\nSuite: stable\nVersion: 1.0\nCodename: ios\nArchitectures: iphoneos-arm64\nComponents: main\nDescription: Tweaks by 0xdevil\nSHA256:\n'; for f in Packages Packages.gz; do printf ' %s %s %s\n' "$(sha256sum "$f" | cut -d' ' -f1)" "$(stat -c%s "$f")" "$f"; done; } > Release
cp ../icon.png CydiaIcon.png; cat Packages
