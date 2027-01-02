# 0xdevil repo

[JinSB](https://github.com/34306/jinsb) tweaks by [0xdevil](https://github.com/20obb). In JinSB open **Sources** and add:

    https://20obb.github.io/0xdevil-repo/

If it is not reachable: `https://raw.githubusercontent.com/20obb/0xdevil-repo/gh-pages/`. JinSB needs iOS 27.0 to 27.2.1.

**With a rootless jailbreak** (Sileo): add the first address in Sileo too. There is App Data Plus as a real tweak (beta, iOS 27),
with its settings in the Settings app. For those PreferenceLoader has to know iOS 27: older ones show no tweak there, then use [TweakSettings](https://creaturecoding.com/repo/).
Use either that or the JinSB version, not both. Source and build: [sileo](sileo).

| Tweak | What it does | Tested on a device |
|---|---|---|
| [ShowMyTouches](jinsb-source/tweaks/ShowMyTouches) | A circle under every finger, on the home screen and in apps | [not yet](docs/TESTING.md) |
| [Terminal](docs/Terminal.md) (beta) | Tabs, light and dark: look at files (read only), and SSH to another computer. No root, no local shell | [not yet](docs/Terminal.md#tested) |
| [App Data Plus](jinsb-source/tweaks/AppDataPlus) (beta) | Touch and hold an app: what it is, and its files. Edit, copy, cut, paste, delete, in tabs; any folder; shake to open; respring and reboot. With a jailbreak also as root | files window, 0.5.1 on a jailbreak; root not yet |

About ShowMyTouches: [installation](docs/INSTALLATION.md), [how it works](docs/ARCHITECTURE.md),
[analysis and what is missing](docs/TECHNICAL_ANALYSIS.md), [compatibility](docs/COMPATIBILITY.md).

## Add a tweak

Put a folder with `package.json`, `tweak.js` and `icon.png` into `jinsb-source/tweaks/`, commit, and publish. The skill
[jinsb-maker](https://github.com/20obb/jinsb-maker) lets Claude Code do all of it. By hand, with its tool:

    perl jinsb.pl check jinsb-source
    perl jinsb.pl publish jinsb-source

Or push a tag `vX.Y.Z`: GitHub Actions then checks, builds and publishes with `tools/build_source.py`.

## Licence

[MIT](LICENSE), © 0xdevil. It does not cover the profile picture `jinsb-source/icon.png`. A tweak with a `LICENSE` file of its own is under that one.

ShowMyTouches is an independent rewrite after the [original](https://github.com/dayanch96/ShowMyTouches) by dvntm, which has no licence. No code or
artwork of it is here; see [original/upstream-reference.md](original/upstream-reference.md).

App Data Plus has its idea from AppData by Fouad Raheb. The code is its own; the two methods of the icon menu it hooks are known from the AppData for JinSB
by johndie. The app icons are fetched the way its author's other tweaks do it, the keyboard focus hooks are known from MilkyWay in JinSB (nullptr), where
iOS tells of a shake from Gravitation (nhphuc09, JinSB pull request 87), respring from iNDT (aydenp) and reboot from PowerModule (Muirey03). Test: `tests/scripts/test_appdataplus.js`, in a browser.
