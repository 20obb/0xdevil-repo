# Installation

You need JinSB 2.6.0 or later, installed and able to inject on your device (iOS 27.0 to 27.2.1; see JinSB's own README).

1. Open JinSB and tap **Inject** as usual.
2. **Sources**: add `https://20obb.github.io/0xdevil-repo/`
   (or `https://raw.githubusercontent.com/20obb/0xdevil-repo/gh-pages/`).
3. Open the source, then **ShowMyTouches**, and install it. It is switched on with that.
4. Touch the screen. Settings: tab **Tweaks**, tap ShowMyTouches.

It goes on when JinSB is closed, until the next respring or restart; then tap Inject again. Settings are kept.

**Update:** refresh Sources and install the new version. If the old one goes on, respring and inject.

**Off:** the switch in the Tweaks tab, or "Enable ShowMyTouches" in the settings. **Remove:** swipe the row in Tweaks.

## If something does not work

| | |
|---|---|
| "not a jinsb source" | Open the address with `repo.json` at its end in Safari. If that is not JSON, use the second address |
| Checksum mismatch | The server still had an old file. Wait ten minutes and refresh |
| Installed, but no circles | Inject first. Then look in the log (first tab, **jinsb**) for lines with `com.showmytouches.jinsb`: `ready` means that it started |
| `[UIApplication sendEvent:] cannot be hooked here` | This version of iOS or JinSB does not allow the hook |
| `too many errors in a row` | The lines before say what failed. Please open an issue with them, your model and iOS version |
| SpringBoard crashes | After the respring switch the tweak off before you inject, and please report it |
