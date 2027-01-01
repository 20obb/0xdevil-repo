# 0xdevil repo

[JinSB](https://github.com/34306/jinsb) tweaks by [0xdevil](https://github.com/20obb). In JinSB open **Sources** and add:

    https://20obb.github.io/0xdevil-repo/

If it is not reachable: `https://raw.githubusercontent.com/20obb/0xdevil-repo/gh-pages/`. JinSB needs iOS 27.0 to 27.2.1.

| Tweak | What it does | Tested on a device |
|---|---|---|
| [ShowMyTouches](jinsb-source/tweaks/ShowMyTouches) | A circle under every finger, on the home screen and in apps | [not yet](docs/TESTING.md) |
| [Terminal](docs/Terminal.md) (beta) | Tabs, light and dark: look at files (read only), and SSH to another computer. No root, no local shell | [not yet](docs/Terminal.md#tested) |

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
