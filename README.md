# demorec-caster

> Automated CLI for generating human-paced demonstration screencasts from YAML scenarios.

`demorec-caster` transforms declarative scenario scripts into realistic demonstration videos and documentation screenshots. Rather than instantaneous DOM clicks and robotic teleports, it simulates human mouse physics (cubic Bézier curves, decelerations, and visual click ripples) and records the application window at 720p HD via FFmpeg `avfoundation` display crop.

## Features

* **Human Mouse Physics**: Injects a visible SVG cursor following natural Bézier trajectories with realistic velocity and click ripple feedback.
* **Declarative Scenarios**: Author multi-tab browser demonstrations using human-readable YAML.
* **Timeline Cue Audio Synchronization**: Align actions with an audio narration track via time anchors (`at: "M:SS"`), automatically inserting elastic pauses to trigger on cue.
* **Dynamic Retina Window Crop**: Automatically queries macOS Retina scale factors (2.0×) and window bounds to crop the browser window with pixel accuracy, downscaling to 720p HD.
* **5 Operational Modes**:
  * **Default Recording Mode**: Full 720p HD MP4 video recording.
  * **Preview Mode (`--preview`)**: Rapid non-recording execution (~4 seconds) to test layout and selectors.
  * **Speed Multiplier (`--speed <factor>`)**: Scale execution velocity (e.g., `2.0x` for fast smoke testing).
  * **Headless Mode (`--headless`)**: Run headlessly in CI to validate DOM selectors without opening windows.
  * **Interactive Step Mode (`--step`)**: Pause before each action and press `[Enter]` to proceed.
  * **Audio Preview Mode (`--listen`)**: Play narration audio through Mac speakers synchronized with preview runs.
  * **Keyframe Snapshots (`action: snapshot`)**: Save high-res PNG screenshots at exact timeline moments for written docs.

## Installation & Requirements

* macOS 12.3+ with Screen Recording permissions granted for your terminal app.
* FFmpeg (`brew install ffmpeg`).
* Node.js 18+.

```bash
npm install
npm run build
```

## Quickstart

Run in visual preview mode (no recording):
```bash
node dist/cli.js scenarios/sample-demo.yaml --preview
```

Generate full demonstration video:
```bash
node dist/cli.js scenarios/sample-demo.yaml --out demo.mp4
```

Run at 2x speed with step-by-step interactive confirmation:
```bash
node dist/cli.js scenarios/sample-demo.yaml --preview --speed 2.0 --step
```

Run headlessly in CI:
```bash
# Validate scenario schema without launching browser (instant CI/agent feedback)
node dist/cli.js validate scenarios/sample-demo.yaml

# Output structured validation diagnostics in JSON format
node dist/cli.js validate scenarios/sample-demo.yaml --json

# Export the canonical JSON Schema for IDEs and AI agents
node dist/cli.js schema -o schemas/scenario.schema.json
```

## Agent Skill

The repo ships an authoring skill for AI coding agents at
[`skills/demorec-caster/SKILL.md`](skills/demorec-caster/SKILL.md), with a
project-local copy for Gemini at
[`.gemini/skills/demorec-caster/SKILL.md`](.gemini/skills/demorec-caster/SKILL.md).
It teaches an agent to plan beats, write and validate scenarios, rehearse
timing, record, and retake failed takes.

Agents that load `SKILL.md` folders will find it when working inside this repo.
To use it from other projects, copy the skill folder into your agent's skills
directory, for example `~/.codex/skills/demorec-caster/` for Codex CLI.

## Scenario YAML Schema

```yaml
version: "1.0"
config:
  window:
    width: 1280
    height: 720
  record: true
  output: "demo.mp4"
  narration: "narration.m4a" # Optional single audio track

tabs:
  - id: docs
    url: "https://docs.example.com"
  - id: console
    url: "https://console.example.com"

steps:
  - tab: docs
    action: pause
    duration: 1000

  - tab: docs
    action: selectText
    selector: ".container p:first-of-type"
    text: "share a reusable configuration"
    duration: 1800
    at: "0:02"

  - tab: docs
    action: scroll
    direction: down
    amount: 400
    duration: 800

  - tab: docs
    action: copyText
    selector: "pre.config-block code"

  - tab: docs
    action: snapshot
    name: "01-docs-yaml" # Saved to snapshots/01-docs-yaml.png

  - action: switchTab
    targetTab: console

  - tab: console
    action: click
    selector: "button[data-test='import-yaml']"

  - tab: console
    action: pasteText
    selector: "textarea.yaml-editor"
    text: "{clipboard}"

  - tab: console
    action: click
    selector: "button[data-test='save-changes']"
    at: "0:30" # Timeline Cue Anchor

  - tab: console
    action: cursorLoader
    pattern: infinity
    duration: 1400
    at: "0:31"

  - tab: console
    action: highlight
    selector: ".resource-status--created"
    shape: outline
    duration: 2500
```

`selectText` temporarily selects an exact phrase within the matched element and keeps the selection visible for `duration` (2000 ms by default). Omit `text` to select the element's full contents. Use `copyText` when the scenario needs a clipboard value.

`markText` adds display-only emphasis when narration names text; it does not change browser selection or clipboard. Its `selector` must match one visible element. Optional nonempty `text` marks that exact phrase; omit it to mark the full block. Keep the whole block in frame; only visible rows are marked, and wrapped lines are marked individually. `duration` defaults to 2500 ms for the sweep, hold, and fade, and scales with playback speed. `at` sets the action start.

`highlight` waits for the target to become visible, then moves the drawn cursor once around it, leaving a fading trail while the real mouse stays parked. Its `selector` should resolve to one element. The default `shape: outline` suits broad results or areas. Use `shape: ring` for compact controls. `duration` (2000 ms by default) covers the gesture and trail fade. It scales with playback speed. Set `at` to align the action with a narration cue.

`cursorLoader` makes one loop on the given `tab` and returns the drawn cursor to its starting position. The mouse stays parked. Choose `pattern: circle` for an arrow that turns along the loop (the default) or `infinity` for a figure eight with a fading trail. `duration` is a positive finite number of milliseconds (1400 by default) and scales with playback speed. Set `at` to align the loop with a narration cue. Use the visible tab and leave the app’s progress indicator in view.

## Testing

```bash
npm test
```

More docs: [docs/](docs/README.md) (how a YAML scenario becomes a recording, troubleshooting) and [CONTRIBUTING.md](CONTRIBUTING.md).
