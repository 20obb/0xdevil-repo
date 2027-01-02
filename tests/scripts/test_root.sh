#!/bin/bash
# The root helper of App Data Plus, on Linux as root: bash tests/scripts/test_root.sh
set -u; cd "$(dirname "$0")/../.."; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; H=$T/h; gcc -Wall -Wextra -Werror -Wno-format-truncation -D_GNU_SOURCE -o "$H" sileo/AppDataPlus/Root/main.c || exit 1; chmod 4755 "$H"; chmod 755 "$T"
n=0; bad=0; is() { n=$((n+1)); [ "$2" = "$3" ] || { bad=$((bad+1)); echo "WRONG $1: '$2', not '$3'"; }; }; say() { "$H" "$@" 2>&1 >/dev/null; }
D=$T/d; mkdir "$D" "$D/mine"; chown 501:501 "$D/mine"; printf old > "$D/f"; chown 25:26 "$D/f"; chmod 640 "$D/f"; ln -s f "$D/l"
is "who asks" "$(NOT_SPRINGBOARD=1 say cat "$D/f")" "Only SpringBoard may ask."; is "no such thing" "$(say nonsense "$D/f")" "Invalid argument"; is "half a path" "$(say rm d/f)" "Not a whole path."
is cat "$("$H" cat "$D/f" 2>/dev/null)" old; is "cat folder" "$(say cat "$D")" "Invalid argument"; mkfifo "$D/p"; is "cat pipe" "$(say cat "$D/p")" "Invalid argument"; rm "$D/p"
is put "$(printf newer | say put "$D/l" 5)" OK; is "through the link" "$(cat "$D/f") $(stat -c '%u:%g %a' "$D/f") $(readlink "$D/l")" "newer 25:26 640 f"
is "cut short" "$(printf ne | say put "$D/f" 5)" "Broken pipe"; is "old one stays" "$(cat "$D/f") $(ls "$D" | wc -l)" "newer 3"
is "put new" "$(printf '' | say put "$D/mine/e" 0) $(stat -c '%u:%g %a %s' "$D/mine/e")" "OK 501:501 644 0"; is "put in nothing" "$(printf x | say put "$D/no/e" 1)" "No such file or directory"
chmod 4755 "$D/f"; is cp "$(say cp "$D/f" "$D/mine/c") $(cat "$D/mine/c") $(stat -c '%u:%g %a' "$D/mine/c")" "OK newer 501:501 755"; is "cp over" "$(say cp "$D/l" "$D/mine/c") $(cat "$D/mine/c")" "File exists newer"
is "cp link" "$(say cp "$D/l" "$D/mine/l") $(readlink "$D/mine/l") $(stat -c %u "$D/mine/l")" "OK f 501"; is "cp folder" "$(say cp "$D/mine" "$D/m2")" "Invalid argument"
is mkdir "$(say mkdir "$D/mine/n") $(stat -c '%u %a' "$D/mine/n")" "OK 501 755"; is "mkdir twice" "$(say mkdir "$D/mine/n")" "File exists"
is mv "$(say mv "$D/mine/c" "$D/c2") $(cat "$D/c2")" "OK newer"; is "mv over" "$(say mv "$D/c2" "$D/f") $(ls "$D" | tr '\n' ' ')" "File exists c2 f l mine "
is "rm full" "$(say rm "$D/mine")" "Directory not empty"; is "rm link" "$(say rm "$D/l") $(cat "$D/f")" "OK newer"; is "rm folder" "$(say rm "$D/mine/n")" OK
printf x > "$D/a b"; printf x > "$D/$(printf 'n\nl')"; touch -d @5 "$D"/*; is ls "$("$H" ls "$D" 2>/dev/null | tr '\0\n' '|_' | tr '|' '\n' | sort | grep -v mine | tr '\n' '|')" "f 1 5 a b|f 1 5 n_l|f 5 5 c2|f 5 5 f|"; is stat "$("$H" stat "$D/f" 2>/dev/null | tr '\0' '|')" "f 5 5 |"
mkdir "$D/locked"; chmod 700 "$D/locked"; printf s > "$D/locked/s"; is "as another user" "$(setpriv --reuid 501 --regid 501 --clear-groups "$H" cat "$D/locked/s" 2>/dev/null)" s; is writable "$(say writable "$D/locked")" OK
echo "$n checks, $bad wrong"; [ $bad = 0 ]
