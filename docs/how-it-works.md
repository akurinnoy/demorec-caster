# From YAML to video

1. **Load and validate.** The runner reads the YAML, interpolates `${ENV}` values, parses it, and validates the result with Zod. A missing variable, YAML error, or schema error stops the run. The `validate` command does this without opening a browser.
2. **Launch Chromium.** Chromium starts with the width and height from `config.window` and a matching viewport.
3. **Open the tabs.** Each configured tab is opened at its URL. The runner injects the virtual cursor overlay into each page and brings the first tab forward.
4. **Run the timeline.** For every step, the runner waits for its `at` anchor when needed, then dispatches the action. Steps without an anchor run after the preceding step completes.
5. **Capture the display.** During a recorded run, FFmpeg uses macOS `avfoundation` to record the screen region cropped to the Chromium window. Capture starts after the tabs open and spans the timeline.
6. **Finish the file.** The runner muxes a configured narration track when it exists. Otherwise it renames the captured video to the requested output path.

`--preview`, `--headless`, `--no-record`, and `config.record: false` disable the screen-capture stage. The browser still runs the scenario actions; these modes do not validate selectors without executing them. Actions can still interact with pages, and `snapshot` can still write PNG files.

## The timeline

`at` is the target start time for a step. It accepts `M:SS` (such as `0:25`) or seconds (such as `45.5`). The runner starts its clock after browser and tab setup and the pre-roll. At speed `S`, it compares the target time divided by `S` with elapsed run time.

If a step is early, the runner waits for its anchor before dispatching it. If it is more than 0.5 seconds late, the runner prints a warning and continues; it does not rewind or cancel earlier work. A long action can therefore leave a later anchored step behind its cue.

Action `duration` values describe time at normal speed. The runner scales timed actions by `--speed`: for example, a 1,000 ms duration takes about 500 ms at `--speed 2`. Actions without a `duration` use their own defaults or complete when their work finishes.

The runner holds about 300 ms before starting the timeline and about 400 ms after the final step. These pre-roll and post-roll intervals are also divided by the speed multiplier.

## What each action looks like

| Action | What appears in the browser or recording |
| --- | --- |
| `goto` | The named tab navigates to the given URL. |
| `scroll` | The page scrolls with a sequence of mouse-wheel movements; the cursor overlay stays parked. |
| `click` | The real mouse glides to the matched element and clicks; the drawn cursor follows and a click ripple appears. |
| `type` | The real mouse moves to and clicks the field, then keyboard input enters the text; the drawn cursor follows the pointer. |
| `copyText` | The real mouse moves to the element, its contents become selected, and the text is copied to the scenario clipboard. |
| `pasteText` | The real mouse clicks the target and a paste keystroke inserts the specified text or `{clipboard}` value. |
| `selectText` | The drawn cursor moves to a text range, the browser visibly selects it for the duration, and the selection is then cleared. |
| `markText` | A yellow overlay sweeps over a text range with the drawn cursor; it does not change browser selection or clipboard. |
| `highlight` | The drawn cursor traces an outline or ring around an element with a fading trail; the real mouse stays parked. |
| `cursorLoader` | The drawn cursor animates in a circle or figure eight; the real mouse stays parked. |
| `switchTab` | The cursor glides to the estimated center of the target tab, shows a wide press ripple under it, and fades out; the tab comes forward and the overlay fades back in at the same x under it. |
| `pause` | The cursor hovers, optionally over a selector, with subtle pointer movement for the specified duration. |
| `hover` | The real mouse moves to a matched element and hovers; the drawn cursor follows. |
| `snapshot` | A PNG screenshot is saved from the selected or active page; this action does not itself show a cue in the browser. |

The drawn cursor is a page overlay that follows real Playwright mouse movements for pointer actions. `markText`, `highlight`, and `cursorLoader` animate that overlay directly, leaving the real mouse parked during their visual cue.

## Loaders

![Circle and infinity cursor loaders](images/loaders.gif)

The circle loader turns the arrow along a loop. The infinity loader draws a figure eight with a fading trail. Both animate the drawn cursor while the real mouse stays parked, so they can fill a short wait without moving the page pointer.

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "loaders.mp4"

tabs:
  - id: console
    url: "file://${PWD}/scenarios/mock-pages/console.html"

steps:
  - action: pause
    tab: console
    selector: ".card"
    duration: 400

  - action: cursorLoader
    tab: console
    pattern: circle
    duration: 1400

  - action: cursorLoader
    tab: console
    pattern: infinity
    duration: 1400

  - action: pause
    tab: console
    selector: ".card"
    duration: 500
```

## Tab switching

![Gliding between browser tabs](images/tab-switch.gif)

The cursor glides up toward the target tab's estimated horizontal position at the viewport's top edge. A wide press ripple then flashes under the tab, the overlay fades out, and the target tab comes forward; the overlay fades back in at the same x under that tab. The x is estimated from tab order and window width. One scenario recording can therefore move between its configured tabs.

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "tab-switch.mp4"

tabs:
  - id: docs
    url: "file://${PWD}/scenarios/mock-pages/docs.html"
  - id: console
    url: "file://${PWD}/scenarios/mock-pages/console.html"

steps:
  - action: pause
    tab: docs
    selector: "h1"
    duration: 400

  - action: switchTab
    targetTab: console

  - action: pause
    tab: console
    selector: ".card"
    duration: 700

  - action: switchTab
    targetTab: docs

  - action: pause
    tab: docs
    selector: "h1"
    duration: 400
```

## Text and block emphasis

![Marking a phrase, a block, and an outline](images/text-marking.gif)

`markText` is display-only: the browser selection and clipboard remain untouched. Set `text` to mark one phrase; omit it to mark the whole matched block. Wrapped lines are marked individually. `highlight` outlines an area with the drawn cursor while the real mouse stays parked. `selectText` is the action that actually selects text, then clears the selection after its duration.

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "text-marking.mp4"

tabs:
  - id: docs
    url: "file://${PWD}/scenarios/mock-pages/docs.html"

steps:
  - action: pause
    tab: docs
    selector: "h1"
    duration: 400

  - action: markText
    tab: docs
    selector: ".container p:first-of-type"
    text: "share a reusable configuration"
    duration: 1600

  - action: scroll
    tab: docs
    direction: down
    amount: 350
    duration: 400

  - action: markText
    tab: docs
    selector: ".code-box"
    duration: 1600

  - action: highlight
    tab: docs
    selector: ".code-box"
    shape: outline
    duration: 1500
```

## How capture becomes the final file

Before recording, the runner asks Chromium for the outer window's screen position and dimensions. The recorder converts those logical coordinates to physical pixels using the macOS display backing scale factor, then crops that rectangle from the `avfoundation` screen capture. It scales the crop to no more than 1280 pixels wide and records at 30 frames per second. A 1280×720 window therefore produces a 720p frame; other window sizes keep their aspect ratio while scaling to the same maximum width.

When `config.narration` names an existing audio file, FFmpeg muxes it with the captured video. If audio is longer, the video is padded with cloned final frames. If video is longer, the audio is padded with silence. If no narration file is configured or found, the captured video is renamed to the final output path; a missing configured file produces a warning.

If a scenario fails after recording starts, the runner stops FFmpeg and preserves the temporary partial recording for diagnosis. It reports the path in the run output.
