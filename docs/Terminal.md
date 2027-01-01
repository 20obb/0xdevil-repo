# Terminal (beta)

Tap the floating icon at the edge of the screen. `help` lists the commands. Swipe up from the bottom, or tap the arrow there, to hide it: SSH goes on.

| Button | |
|---|---|
| ⌘ | commands, copy the text, close |
| Book | the servers you signed in to (never the password), and some folders |
| + and squares | new tab, all tabs (eight at most) |

## An icon on the Home Screen

JinSB cannot install an app, so this is a web page whose tap the tweak takes over:

1. In Safari open https://20obb.github.io/0xdevil-repo/terminal/
2. Share, **Add to Home Screen**, and keep the name **Terminal**.

Which method iOS 27 calls for such a tap is not certain. The log of JinSB says "Home Screen icon: ..." with those that were found. If the page opens instead of the console, use the floating icon, and please report that line.

## Look

Dark and light follow the iPhone, or the setting. The buttons ask WebKit for the glass of iOS (`-apple-visual-effect`); the log says "glass of iOS" when it could be turned on. Otherwise they are drawn to look like it.

| | |
|---|---|
| Files | `ls`, `cd`, `pwd`, `cat`: reading only, nothing is ever changed. It sees what iOS lets SpringBoard (user `mobile`) see; what belongs to root says "iOS does not allow it" |
| Device | `info`, `open <bundle id>` |
| SpringBoard | `js <code>` runs JavaScript there, as a tweak would. **This one can change things, and a mistake can crash SpringBoard** |
| SSH | `ssh user@host [-p port]`, with a password or keyboard-interactive |

There is no local shell: an iPhone without a jailbreak has no `sh`, and a JinSB tweak cannot bring programs along.

## Safety

- It does not open while the device is locked, and closes when it gets locked.
- A new SSH server shows its key first, and you are asked. If a known key changes, it refuses; `forget <host>` if you know why.
- Passwords are not stored. What a server sends is shown as text, and the page cannot load anything from the network.
- SSH: curve25519 or P-256, Ed25519/ECDSA/RSA (2048 bits and more) host keys, AES-CTR with HMAC-SHA-256, all through WebCrypto.

## Not there yet

Landscape. Signing in with a key, copying files, a keyboard other than English, new keys during a session (after many gigabytes).

## Tested

| | |
|---|---|
| Commands, keys, tabs, menus, both looks, icon, lock, switch | PASS, 14 of 14 in a desktop browser (`tests/scripts/test_term.js`), 2027-01-01 |
| SSH with github.com: key exchange, the published Ed25519 fingerprint, encrypted answer | PASS, same |
| SSH with git.charm.sh: a whole session without a password, colors, arrows, new size | PASS, same |
| SSH sign-in with a password | NOT TESTED against a server |
| Everything on an iPhone | NOT TESTED |
