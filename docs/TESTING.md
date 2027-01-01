# Testing

PASS, FAIL, NOT TESTED, BLOCKED. A device test is PASS only after somebody has done it on a device and written down which.

## Static and simulated

| Test | How | Status |
|---|---|---|
| tweak.js in both engines, simulated | `node tests/scripts/test_tweak.js` | PASS, 56 of 56, 2027-01-01 (in a browser; Node was not at hand) |
| Syntax of all scripts | `node --check` | BLOCKED: GitHub Actions does not start jobs for the account (billing) |
| package.json, settings, identifiers, icons, files | `build_source.py check` | BLOCKED: GitHub Actions does not start jobs for the account (billing) |
| The checks find mistakes | `unittest` in tests/package-validation | BLOCKED: GitHub Actions does not start jobs for the account (billing) |
| repo.json and packages as JinSB reads them | `build_source.py verify` | BLOCKED: GitHub Actions does not start jobs for the account (billing) |
| Same bytes as JinSB's `make_source.py` | `diff -r` in validate.yml | BLOCKED: GitHub Actions does not start jobs for the account (billing) |
| Source published | `jinsb.pl publish` of [jinsb-maker](https://github.com/20obb/jinsb-maker); files compared after the upload | PASS for 1.0.1, 2027-01-01. release.yml: BLOCKED, as above |

The simulation follows JinSB's code for selectors, argument counts, values, hooks, timers, settings and the switch. It does
not show how UIKit draws or which touches SpringBoard gets.

## On a device

No device was available when this was written.

| # | Test | Expected | Status | Device, iOS, date |
|---|---|---|---|---|
| 1 | Add the source in JinSB | "ShowMyTouches" in the list, with its icon | NOT TESTED | |
| 2 | Refresh Sources | no error | NOT TESTED | |
| 3 | Find ShowMyTouches | found, also by search | NOT TESTED | |
| 4 | Open the package | name, version, description | NOT TESTED | |
| 5 | Install | no checksum error; log: `[JS com.showmytouches.jinsb] ready` | NOT TESTED | |
| 6 | Switch on | log: `it stays without jinsb` | NOT TESTED | |
| 7 | Touch the home screen | one circle under the finger, not two | NOT TESTED | |
| 8 | Touch and scroll in an app | the circle follows until the finger is up | NOT TESTED | |
| 9 | Several fingers | a circle under each | NOT TESTED | |
| 10 | Type fast | every key arrives, also where a circle is still fading | NOT TESTED | |
| 11 | Swipe home, Control Centre, notifications | work as before; no circle stays | NOT TESTED | |
| 12 | Landscape | circles are under the fingers | NOT TESTED | |
| 13 | Lock and unlock, then touch | circles again | NOT TESTED | |
| 14 | Switch off, also with a finger down | circles vanish at once | NOT TESTED | |
| 15 | Change each setting | shows with the next touch | NOT TESTED | |
| 16 | Close JinSB | circles go on | NOT TESTED | |
| 17 | Respring, inject | settings are kept, circles again | NOT TESTED | |
| 18 | Use it for an hour | no crash, no lag, no unusual heat | NOT TESTED | |
| 19 | Remove the tweak | nothing is left | NOT TESTED | |
