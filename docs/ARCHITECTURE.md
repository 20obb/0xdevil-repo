# Architecture

    jinsb-source/                 what is edited: source.json, tweaks/ShowMyTouches/{package.json, tweak.js, icon.png}
    tools/build_source.py         checks it, writes repo.json, packages/, icons/, and reads the result as JinSB would
    tests/package-validation/     the checks find what they should
    tests/scripts/                tweak.js against an imitation of SpringBoard, in both engines
    .github/workflows/            validate.yml on every push and pull request; release.yml on a tag v*
    branch gh-pages               the published source; made by release.yml, never by hand

`jinsb-source/` has the layout of JinSB's `source_template`, so its `make_source.py` builds it too, with the same bytes.

## From a touch to a circle

    SpringBoard: -[UIApplication sendEvent:]
      1. orig()                                 always, and first
      2. off? not a touch event?                back at once
      3. for each touch, by phase
           began               window there? -> position -> new circle, or the one of the same finger
           moved               position -> setCenter:
           ended, cancelled    the last touch of this circle? -> fade, then remove

**One window of our own** (`ready`, `dropOverlay`). The original puts its views into the window of the touch. Here they are
in one window over everything that takes no touches, so that switching off removes one thing. It is made with the first touch,
hidden after five seconds without one, and made again when the touched window is on another display or the scene has gone.

**Positions** go through the display's `fixedCoordinateSpace`: neither the gesture window nor a window without a root view
controller turns with the interface.

**One finger, two touches.** On the home screen SpringBoard gets a finger twice, in the gesture window and in the window under
it. Two fingers cannot be within one point of each other, so a touch that begins there belongs to the circle that is there. The
circle goes when the last of its touches ends, for example when a system gesture has cancelled only one.

**Which touch is it** (`known`). In the resident engine an object is always the same JavaScript object, so the `Map` finds it. In the
other engine it is not, and `isEqual:` decides. `UITouch` objects are held only while their finger is down.

**Lost ends.** UIKit can use a touch object again, and an end might never arrive. Each new touch first removes circles whose
touch has ended.

**Errors.** One in our code never reaches SpringBoard. It removes all circles with their window and is logged. After five in a row the
tweak stays quiet until a setting or its switch is changed.

## What it costs

| | |
|---|---|
| Switched off in the list of tweaks | the method has its original code back (resident engine) |
| "Enable ShowMyTouches" off | the hook runs and returns; no messages |
| An event without touches | 1 message |
| A move of one finger | 7 messages, 8 in the other engine |
| A touch | one view and, with a fade, one timer that fires once |
| No touch for five seconds | nothing: no timer, no visible window |

There is no repeating timer and no display link.
