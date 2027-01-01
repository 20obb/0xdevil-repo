# ShowMyTouches for JinSB

A circle under every finger, on the home screen and in apps: [ShowMyTouches](https://github.com/dayanch96/ShowMyTouches)
by dvntm, rewritten as a JavaScript tweak for [JinSB](https://github.com/34306/jinsb), with a source to install it from.

> **Not yet tried on a device.** It was written against the source code of JinSB 2.6.0 and is tested against an imitation
> of its script engines. What is verified and what is not: [docs/TESTING.md](docs/TESTING.md).

## Install

In JinSB open **Sources**, add this address, then install **ShowMyTouches**:

    https://20obb.github.io/ShowMyTouches-JinSB/

If it is not reachable: `https://raw.githubusercontent.com/20obb/ShowMyTouches-JinSB/gh-pages/`.
Step by step, and what to do if something does not work: [docs/INSTALLATION.md](docs/INSTALLATION.md).

JinSB runs on iOS 27.0 to 27.2.1 and needs no jailbreak. For a jailbroken iPhone use the original tweak.

## Settings

| Setting | | Default |
|---|---|---|
| Enable ShowMyTouches | switch | on |
| Touch size | 20 to 100 pt | 40 |
| Touch opacity | 10 to 100 % | 100 |
| Touch color | System, or one of 11 colors | System (the original's translucent gray) |
| Border width | 0 to 10 pt | 3 |
| Border color | one of 11 colors | Gray |
| Fade animation | switch | on |
| Fade duration | 0.1 to 3 s | 0.3 |

They apply from the next touch. Not in this version: Morph, Comet, a custom image, idle breathing, "only for recording"
([why](docs/TECHNICAL_ANALYSIS.md#5-unsupported-features)).

## Work on it

    python3 tools/build_source.py check              # every mistake in jinsb-source/
    python3 tools/build_source.py build -o public    # what the web server gets
    python3 -m unittest discover -s tests/package-validation
    node tests/scripts/test_tweak.js

To release: raise `version` in `jinsb-source/tweaks/ShowMyTouches/package.json`, commit, and push a tag with the same number
(`git tag v1.0.1 && git push origin v1.0.1`). The workflow checks, builds and publishes.

## Credits and licence

The idea, the look and the defaults are those of **ShowMyTouches** by [dvntm (dayanch96)](https://github.com/dayanch96),
who credits [Artem Kasper](https://github.com/Kesa2773) for the hook. This is an independent rewrite: no code or artwork
of the original is in this repository. The original has no licence file, so its author keeps all rights to it; see
[original/upstream-reference.md](original/upstream-reference.md). This repository has not been given a licence yet either.
