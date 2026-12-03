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
| `scroll` | The page scrolls with a sequence of mouse-wheel movements; the cursor overlay stays parked, with two small up/down chevrons pulsing beside it while wheel input runs and fading out when scrolling stops. |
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

## Click

The real mouse glides to the target, the drawn cursor follows, and a click ripple appears at the pointer. In the recording, the Import YAML button opens the editor and exposes `textarea.yaml-editor`.

![Click ripple on the Import YAML button](images/click.gif)

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "click.mp4"

tabs:
  - id: console
    url: "file://${PWD}/scenarios/mock-pages/console.html"

steps:
  - action: pause
    tab: console
    selector: ".card"
    duration: 400

  - action: click
    tab: console
    selector: "button[data-test='import-yaml']"

  - action: pause
    tab: console
    selector: "textarea.yaml-editor"
    duration: 900
```

`click` requires `tab` and `selector`, has no configurable duration, and finishes after the glide, the click, and a short dwell at the target. It accepts `at` to set its start on the timeline. Use it when the UI change is the point of the beat. For a control you only want to point out, use `highlight` instead.

## Typing

The real mouse clicks the YAML editor, then the text appears one character at a time with the drawn cursor at the pointer. The recording starts with the editor hidden, so the first click opens it before typing.

![Text entered character by character in the YAML editor](images/type.gif)

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "type.mp4"

tabs:
  - id: console
    url: "file://${PWD}/scenarios/mock-pages/console.html"

steps:
  - action: click
    tab: console
    selector: "button[data-test='import-yaml']"

  - action: type
    tab: console
    selector: "textarea.yaml-editor"
    text: "name: demo-settings\nenabled: true"
    delay: 60

  - action: pause
    tab: console
    selector: "textarea.yaml-editor"
    duration: 800
```

`type` requires `tab`, `selector`, and `text`. `delay` is the per-character delay, 80 ms by default, and it is divided by `--speed` with a 10 ms floor. Typing inserts at the click point and does not clear an existing value. Use it for short values where the keystrokes help the audience follow the input. Use `pasteText` for long blocks.

## Scrolling

The page scrolls down to the example configuration and then back up. The wheel movement is spread across the duration while the drawn cursor stays parked. While wheel input runs, two small up/down chevrons pulse beside the parked cursor and fade out when scrolling stops.

![Scrolling from the guide heading to the example configuration](images/scroll.gif)

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "scroll.mp4"

tabs:
  - id: docs
    url: "file://${PWD}/scenarios/mock-pages/docs.html"

steps:
  - action: pause
    tab: docs
    selector: "h1"
    duration: 400

  - action: scroll
    tab: docs
    direction: down
    amount: 420
    duration: 700

  - action: pause
    tab: docs
    selector: ".code-box"
    duration: 600

  - action: scroll
    tab: docs
    direction: up
    amount: 420
    duration: 700
```

`scroll` requires `tab`, `direction` (`up` or `down`), and a positive `amount`. `duration` is 1000 ms by default and scales with playback speed. Use it to reveal content beyond the viewport or return to an earlier landmark. The cursor does not travel with the wheel.

## Navigating a tab

`goto` sends a configured tab to a URL. The page changes in place and the address bar updates; no cursor cue is drawn, so the page change is the whole effect.

![The guide tab navigating to the console page](images/goto.gif)

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "goto.mp4"

tabs:
  - id: docs
    url: "file://${PWD}/scenarios/mock-pages/docs.html"

steps:
  - action: pause
    tab: docs
    selector: "h1"
    duration: 400

  - action: goto
    tab: docs
    url: "file://${PWD}/scenarios/mock-pages/console.html"

  - action: pause
    tab: docs
    selector: ".card"
    duration: 700
```

`goto` requires `tab` and an absolute `url`, has no duration, and accepts `at`. Use it when a tab must change route during the take; it does not open a new tab.

## Text selection

The drawn cursor moves to the named phrase, the browser selects it, and the selection stays visible for the hold. It is then cleared, leaving the page as it was.

![A phrase selected in the guide paragraph](images/select-text.gif)

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "select-text.mp4"

tabs:
  - id: docs
    url: "file://${PWD}/scenarios/mock-pages/docs.html"

steps:
  - action: pause
    tab: docs
    selector: "h1"
    duration: 400

  - action: selectText
    tab: docs
    selector: ".container p:first-of-type"
    text: "share a reusable configuration"
    duration: 1800

  - action: pause
    tab: docs
    selector: "h1"
    duration: 400
```

`selectText` requires a `selector` that matches one visible element. `text` is the exact nonempty phrase to select and `duration` is 2000 ms by default; omit `text` to select the element's full contents. Use it when the audience should see the browser's own selection, and use `copyText` when a later step needs the clipboard.

## Text marking

A yellow overlay sweeps over the first paragraph, then over the full example block. The drawn cursor follows the sweep, and the browser selection and clipboard remain unchanged.

![A phrase and a code block marked with yellow overlays](images/mark-text.gif)

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "mark-text.mp4"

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
    duration: 500

  - action: markText
    tab: docs
    selector: ".code-box"
    duration: 1600
```

`markText` requires a `selector` that matches one visible element. Set `text` to mark one exact phrase and `duration` to change the 2500 ms sweep, hold, and fade; omit `text` to mark the full block. Only visible rows are marked, and wrapped lines receive separate marks. Use it when narration names text without changing browser state.

## Highlight

The drawn cursor traces a ring around the Import YAML button, then an outline around the created status. A fading trail follows the cursor while the real mouse stays parked.

![A ring around the Import YAML button and an outline around the created status](images/highlight.gif)

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "highlight.mp4"

tabs:
  - id: console
    url: "file://${PWD}/scenarios/mock-pages/console.html"

steps:
  - action: highlight
    tab: console
    selector: "button[data-test='import-yaml']"
    shape: ring
    duration: 1500

  - action: click
    tab: console
    selector: "button[data-test='import-yaml']"

  - action: click
    tab: console
    selector: "button[data-test='save-changes']"

  - action: pause
    tab: console
    duration: 1400

  - action: highlight
    tab: console
    selector: ".resource-status--created"
    shape: outline
    duration: 1800
```

`highlight` requires a `selector` that resolves to one element. `shape` defaults to `outline` for broad areas; use `ring` for compact controls. `duration` is 2000 ms by default and covers the gesture and trail fade. Use it to point at a result without moving the page pointer.

## Cursor loaders

The drawn cursor makes a circle, then a figure eight, and returns to its starting position after each loop. The real mouse stays parked through both patterns.

![Circle and infinity cursor loaders](images/loaders.gif)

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

`cursorLoader` requires `tab` and accepts `at` to align the loop with a cue. `pattern` defaults to `circle`; `infinity` adds a fading trail. `duration` is 1400 ms by default and scales with playback speed. Use it during a brief wait with the application's progress indicator in view.

## Tab switching

The drawn cursor glides toward the target tab's estimated position at the top edge. A wide press ripple appears under the tab, the overlay fades out, the target tab comes forward, and the overlay fades back in at the same x.

![The cursor moving between the guide and console tabs](images/tab-switch.gif)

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

`switchTab` requires `targetTab`, the id of a tab declared in `tabs`. It has no selector or duration, and accepts `at` to set its start. The x position is estimated from tab order and window width. Use it to move between the scenario's configured pages in one take.

## Clipboard copy and paste

The scenario first scrolls to the example so the selection is visible, then selects and copies the code. After the tab switch, the editor receives the copied YAML through a paste keystroke.

![YAML copied from the guide and pasted into the console editor](images/clipboard.gif)

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "clipboard.mp4"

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

  - action: scroll
    tab: docs
    direction: down
    amount: 350
    duration: 600

  - action: pause
    tab: docs
    selector: ".code-box"
    duration: 400

  - action: copyText
    tab: docs
    selector: "pre.config-block code"

  - action: pause
    tab: docs
    selector: ".code-box"
    duration: 700

  - action: switchTab
    targetTab: console

  - action: click
    tab: console
    selector: "button[data-test='import-yaml']"

  - action: pasteText
    tab: console
    selector: "textarea.yaml-editor"
    text: "{clipboard}"

  - action: pause
    tab: console
    selector: "textarea.yaml-editor"
    duration: 800
```

`copyText` copies the matched element's full text and has no duration. `pasteText` clicks its target, writes `text` to the clipboard, and presses Cmd+V; `text` defaults to `{clipboard}`, and a literal string pastes fixed text instead. Paste inserts at the click point and does not clear an existing value. Use this pair to carry a value between pages. Both actions change the browser clipboard.

## Hover

The real mouse moves to the Import YAML button, and its hover color appears. The closing pause holds that state on screen.

![The Import YAML button in its hover state](images/hover.gif)

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "hover.mp4"

tabs:
  - id: console
    url: "file://${PWD}/scenarios/mock-pages/console.html"

steps:
  - action: pause
    tab: console
    selector: ".card"
    duration: 400

  - action: hover
    tab: console
    selector: "button[data-test='import-yaml']"
    duration: 1600

  - action: pause
    tab: console
    selector: "button[data-test='import-yaml']"
    duration: 800
```

`hover` requires `tab` and `selector`; its `duration` defaults to 2000 ms. Use it to reveal a CSS hover state.

## Pause

`pause` holds the current view. With a `selector`, the drawn cursor moves to the target and then makes small movements. Without one, the cursor stays where it is on the active tab.

![The cursor moving to the Import YAML button and holding](images/pause.gif)

*Recorded from the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "pause.mp4"

tabs:
  - id: console
    url: "file://${PWD}/scenarios/mock-pages/console.html"

steps:
  - action: pause
    tab: console
    selector: "button[data-test='import-yaml']"
    duration: 1600
```

`pause` requires `duration` and accepts an optional `selector`. It always runs on the active tab, so `tab` is accepted but not used. Use it to let viewers read a result or to leave room for narration. Use `hover` first when the point is a CSS hover state.

## Snapshots

This scenario pauses on the guide heading and saves a PNG. Snapshot has no on-screen cue, so the browser view does not change when the file is written. The image below is the file produced by this run.

![Snapshot of the guide heading](images/snapshot.png)

*Produced by the scenario below.*

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: false
  output: "snapshot.mp4"

tabs:
  - id: docs
    url: "file://${PWD}/scenarios/mock-pages/docs.html"

steps:
  - action: pause
    tab: docs
    selector: "h1"
    duration: 300

  - action: snapshot
    tab: docs
    name: "snapshot"
```

`snapshot` requires `name`, adds a missing `.png` extension, and writes to `./snapshots` unless `--snapshot-dir` is set. `tab` defaults to the active tab and `fullPage` defaults to `false`. Use it for documentation stills. It writes the file even when screen recording is disabled, shows no cue in the browser, and leaves `output` unused.

## Narration

The caster does not synthesize speech. Set `config.narration` to an existing audio file:

```yaml
config:
  narration: "narration/demo.m4a"
```

The path resolves relative to the scenario file. A recorded run asks FFmpeg to mux the file with the captured video. The mux pads the shorter track: cloned final frames for video, trailing silence for audio. It does not cut the longer track. A missing configured file produces a warning and leaves the capture without muxed narration.

`--listen` plays the configured file through the Mac's speakers during a preview, so you can check cue timing without recording. It plays only when the scenario names an existing file.

To create narration, generate an audio track with a TTS tool such as Kokoro-82M (for example, the `am_michael` voice), or record your own voice, save it in a format FFmpeg can read, and point `config.narration` at the file. The caster does not synthesize or ship narration; there is no built-in TTS command and no separate narration CLI flag.

## How capture becomes the final file

Before recording, the runner asks Chromium for the outer window's screen position and dimensions. The recorder converts those logical coordinates to physical pixels using the macOS display backing scale factor, then crops that rectangle from the `avfoundation` screen capture. It scales the crop to no more than 1280 pixels wide and records at 30 frames per second. A 1280×720 window therefore produces a 720p frame; other window sizes keep their aspect ratio while scaling to the same maximum width.

When `config.narration` names an existing file, the runner muxes it as described in [Narration](#narration). If no narration file is configured or found, the captured video is renamed to the final output path; a missing configured file produces a warning.

If a scenario fails after recording starts, the runner stops FFmpeg and preserves the temporary partial recording for diagnosis. It reports the path in the run output.
