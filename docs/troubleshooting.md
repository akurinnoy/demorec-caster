# Troubleshooting

Run commands from the repository root. Rebuild with `npm run build` before using `dist/cli.js`.

## Screen capture is blank or does not start

**Symptom:** Recording starts with a blank picture, fails before capture, or reports that no screen device is available.

**Cause:** macOS screen capture requires Screen Recording permission for the terminal app. FFmpeg also needs to see an AVFoundation display device. Device numbers can vary between machines and displays.

**Fix:** In macOS **System Settings → Privacy & Security → Screen Recording**, allow the terminal app, then restart that app and retry. `ScreenRecorder` lists AVFoundation devices and `parseDisplayDeviceIndex` finds the index for `Capture screen 0` (falling back to the first listed capture screen). Check FFmpeg's device-list error in the log if no display is found. To exercise browser actions without starting screen capture, use `--preview`:

```sh
node dist/cli.js scenarios/sample-demo.yaml --preview
```

## FFmpeg is missing or not found

**Symptom:** The run reports that `ffmpeg` or `ffprobe` could not be started.

**Cause:** Recording and audio/video muxing invoke these executables by name, so they must be installed and available on `PATH`.

**Fix:** On macOS, install FFmpeg with `brew install ffmpeg`. Confirm both commands resolve in the same terminal before recording:

```sh
ffmpeg -version
ffprobe -version
```

## A selector is missing, renamed, or matches the wrong element

**Symptom:** A browser action fails with an invalid selector, no match, multiple matches, or a hidden element.

**Cause:** The live page structure changed, the selector is invalid, or it no longer identifies one visible target. `validate` checks YAML and scenario structure; it does not open pages or test selectors.

**Fix:** Validate the scenario, then run it in preview to exercise selectors and actions:

```sh
node dist/cli.js validate scenarios/sample-demo.yaml
node dist/cli.js scenarios/sample-demo.yaml --preview
```

Preview still executes scenario actions, including clicks, typing, clipboard writes, and pastes. Use a disposable local fixture or test account when those actions can change data.

## `npm run dev` fails with `__name` inside `page.evaluate`

**Symptom:** A browser callback reports `ReferenceError: __name is not defined` during a development run.

**Cause:** `tsx` transforms TypeScript callbacks, and Playwright serializes `page.evaluate` callbacks to run in the browser, where a generated helper reference may not exist.

**Fix:** Keep evaluated callbacks self-contained and pass needed values as serializable arguments; avoid referencing imported or outer-scope helpers inside them. Rebuild and retry through the compiled CLI to distinguish a development transform issue:

```sh
npm run build
node dist/cli.js scenarios/sample-demo.yaml --preview
```

## Cursor or overlay is offset, or snaps at the end of a sweep

**Symptom:** A drawn cursor misses its intended point, or a multi-line text sweep jumps as it enters the hold.

**Cause:** Cursor placement must account for the pointer graphic's hotspot. A Web Animations API cursor sweep can snap if its last keyframe ends below offset `1`.

**Fix:** Use the shared `CURSOR_HOTSPOT` coordinates when positioning cursor overlays. For a sweep, keep the final cursor keyframe at offset `1`; the `markText` implementation does this. Check frames during approach, sweep, hold, fade, and cleanup to see where alignment first changes.

## Narration and actions drift out of sync

**Symptom:** An action happens before or after the spoken cue, or the finished video has a silent or frozen tail.

**Cause:** `at` anchors are target times on the scenario timeline, scaled by `--speed`. Time spent in earlier actions counts toward later anchors; an action that runs past its target cannot be pulled back. During muxing, the shorter track is padded: video gets cloned trailing frames when audio is longer, and audio gets trailing silence when video is longer.

**Fix:** Set each `at` value to the cue's start time, then adjust preceding action durations and the anchor together. Use `--listen` with a configured narration file to rehearse it through the speakers during preview. Mux padding aligns track endings; it does not correct an incorrectly timed action:

```sh
node dist/cli.js scenarios/sample-demo.yaml --preview --listen
```

## A failed take leaves a partial recording

**Symptom:** The run stops at an action and prints `Partial recording saved for diagnostics` followed by a path.

**Cause:** The runner logs each action as `[Step n/N] action...`; when a recorded run fails after capture starts, it stops FFmpeg and preserves the temporary clip for diagnosis.

**Fix:** Keep the failing step number and the printed clip path. Inspect the log and nearby video frames, correct the specific action, and retake the smallest affected beat rather than repeating the whole scenario.

## Preview or headless mode still changes data

**Symptom:** A preview or headless run changes a page even though it creates no screen recording.

**Cause:** These modes disable capture, but the runner still opens pages and executes scenario steps. Actions such as `click`, `type`, `copyText`, and `pasteText` can have effects; snapshot actions also write image files.

**Fix:** Run against deterministic local fixtures or a disposable target. Treat both `--preview` and `--headless` as action-running modes, not as validation-only commands. Use `validate` when you only need to check YAML and scenario structure.

## Collecting evidence

When reporting a failure, include:

- The log lines around the error, including `[Step n/N] action...` and any FFmpeg diagnostics.
- The partial clip path printed by the runner, if recording had started.
- Frames or screenshots from just before, during, and just after the failing action.
