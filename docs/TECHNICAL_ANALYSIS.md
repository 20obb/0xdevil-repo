# Technical analysis

Based on the source code of ShowMyTouches 2.0 (`aaaae9f`) and JinSB 2.6.0 (`388ee8c`). File names without a path are in
`jinsb/` of the JinSB repository. Statements about iOS that no source code here proves are marked **(assumed)**.

## 1. Original architecture

| Part | What it does |
|---|---|
| `Tweak.x` | Hooks `-[UIApplication sendEvent:]` in SpringBoard only. Runs the original, then goes through `allTouches`: began = show, moved = move, ended or cancelled = remove |
| `SMTManager` | Ties a `SMTTouchView` to each `UITouch` with an associated object and adds it to `touch.window` |
| `SMTTouchView` | Plain: a `UIView` with background, border and corner radius. Morph: a `CAShapeLayer` whose outline is computed for every frame. Comet: a second shape layer with up to 160 points. A `CADisplayLink` drives both |
| Release | Opacity to 0 and scale to 1.5, ease-out, 0.3 s |
| Rest | "Breathing" to 1.07 after 0.35 s without movement |
| `SMTUserDefaults` | Settings in a defaults suite, edited in a PreferenceLoader bundle |
| `RPScreenRecorder` | For "only for recording" |

It is for iOS 14 and later, on a jailbreak with Substrate or a replacement, or sideloaded into one app. No other
dependencies. No licence.

Why a hook in SpringBoard shows touches on apps: SpringBoard watches for system gestures everywhere, so the touches of
the whole screen also arrive in its system gesture window. The layers have `allowsHitTesting = NO`, or the render server
would find the circle under the finger and give the touch to SpringBoard instead of the app.

## 2. JinSB's runtime

JinSB is an app, **not a jailbreak tweak**: it gets into SpringBoard with a kernel exploit and cannot load foreign native
code. What a source offers is therefore JavaScript, run by one of two engines:

| | `resident.js` / `Resident.m` | `Script.m` |
|---|---|---|
| Runs in | SpringBoard's own JavaScriptCore, main thread | the JinSB app, each message crosses the process |
| Lives until | the next respring | JinSB ends |
| Used | first ("Stay without jinsb", on by default) | when the other one does not start |
| The same object twice | the same JavaScript object | a new one each time |
| An Objective-C exception | becomes a JavaScript error | may end SpringBoard |

The script must work in both. It sees `cls hook always filter views after every pref setPref onPrefs onSwitch whenGone
traffic post log device`, and nothing of a browser or Node.

**Sources** (`Sources.m`). The app fetches `<address>/repo.json`, lists its `packages`, downloads `file` (relative to
repo.json), compares `sha256`, and stores the JSON with its `script` and `prefs`. Sizes: 64 MB index, 2 MB package.
Identifiers: letters, digits, `. - _`, at most 100. Updates compare versions as numbers.

**Settings** (`sources_prefs_schema`, `Prefs.m`). Five kinds: switch, slider, text, choice, note. Kept in the app's
defaults and a second file. A change reaches `onPrefs` about 0.15 s later.

**Life cycle.** The tweak's switch calls `onSwitch(false)`; hooks then pass calls on and timers do nothing. Removing or
updating a tweak goes through the same call. Whatever a script put on the screen, it has to remove there.

## 3. API compatibility

| Needed | In JinSB | Result |
|---|---|---|
| Hook `sendEvent:` | `hook()`; returns nothing and takes one object, so `resident.js` uses its "capture" way. Not in its `NEVER` list. Main thread, as scripts require | possible |
| `allTouches` | An `NSSet` stays an object; `allObjects` gives an array | possible |
| Associated objects | not offered | a `Map` in the script |
| `CGPoint`, `CGRect`, `CGAffineTransform` | flat arrays | possible |
| `CGColor` | an opaque pointer that nothing retains | only from a plain `UIColor` that the script holds |
| Blocks (`animateWithDuration:animations:`, completion) | refused: "a block cannot come from a script" | `beginAnimations:context:` and `after()` |
| `CADisplayLink` | needs a target object; `newClass` exists in one engine only and is for JinSB's own tweaks | not used |
| Window over apps | NetHUD does it from a script (level 100000000, no interaction) | possible |
| Coordinates of the gesture window | ClipLog converts them to `fixedCoordinateSpace` | possible |

## 4. Implementation strategy

The same hook as the original, with circles in one window of our own instead of in `touch.window`. Details and reasons:
[ARCHITECTURE.md](ARCHITECTURE.md).

Other ways that were looked at: recognizers on `_UISystemGestureManager` (ClipLog has one) recognise gestures, not every
finger, and can take touches away from apps. HID events need C functions and callbacks that the script functions do not
offer. Polling sees no touches. So there is no second way if `sendEvent:` should turn out not to work; the script then
fails at the start and JinSB's log says so.

## 5. Unsupported features

| Of the original | Why not |
|---|---|
| Morph | Its outline is computed from a grid of distances for each frame, at up to 120 Hz, and handed over as a `CGPath`. Each path element would be a call out of JavaScript: far beyond a frame |
| Comet | Needs a display link and a new path per frame, as above |
| Custom image | No image setting in JinSB, and no way for the script to a file the user picks |
| Idle breathing | Possible in principle. Left out: every move of a finger would have to stop and plan an animation |
| Only for recording | Possible in principle. Left out because whether iOS 27 reports a recording to SpringBoard could not be checked |
| Corner radius | The circle is always round, as was asked for |
| Any color | JinSB has no color picker: a palette |
| Ease-out | The fade uses UIKit's default curve |

New here: opacity, and a fade-in of at most 0.12 s.

## 6. iOS compatibility

JinSB decides: iOS 27.0 to 27.2.1 and betas from 27.0 beta 3. See [COMPATIBILITY.md](COMPATIBILITY.md).

## 7. Known technical risks

1. **Nothing here has run on a device.** The engines are imitated in the tests, UIKit is not.
2. SpringBoard gets the touches of apps through the gesture window **(assumed** for iOS 27: the original relies on it, and
   ClipLog's swipe on the keyboard of any app shows that recognizers there see them).
3. If iOS cancels those touches early, for example once an app scrolls, a circle would vanish while the finger is down.
   The original would show the same.
4. Secure parts of the system (passcode, some payment sheets) may keep touches from SpringBoard **(assumed)**.
5. `allowsHitTesting` is private. The script asks whether it is there. Without it a tap on a circle that is still fading
   might not reach the app.
6. In the `Script.m` engine a move costs about eight messages between processes; fast drawing with many fingers may lag.
   The README of JinSB's template gives up to a millisecond per hook.
7. JavaScriptCore keeps the handle of a `UITouch` until its next garbage collection, somewhat longer than UIKit would. The
   script itself lets go at the end of the touch.
8. A version of JinSB may change its script functions. The CI compares the package format with a fixed version only.
