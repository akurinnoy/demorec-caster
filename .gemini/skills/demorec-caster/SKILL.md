---
name: demorec-caster
description: >-
  Use when creating or retaking a technical browser walkthrough with demorec-caster,
  validating a scenario, aligning narration with screen actions, or capturing
  documentation screenshots.
license: EPL-2.0
metadata:
  version: 1.0.0
---

# demorec-caster Agent Skill

## Plan what the audience sees

Give each section one result the audience can verify. For each beat, pair a narration cue or viewing moment with a cursor action and the evidence that should be visible.

| Beat | Screen action | Evidence to hold |
| --- | --- | --- |
| Find a setting in the guide | Pause on the heading, scroll to the example, use `selectText` on the phrase being explained, and `copyText` if you will paste the example later. | The selected example and enough surrounding context to identify its source. |
| Apply the setting | Use `switchTab`, then `pasteText`. Show the example value being replaced, if needed. | The exact field that will be saved. |
| Confirm the result | Click Save, then show the effect in the application. | The save confirmation and the visible result of the change. |

Keep related actions in one take when the transition explains where a value came from. Keep tabs visible when they orient the viewer. Allow enough time to read each cue at the intended playback size. Speed up idle waits while preserving the progress the narration refers to.

Use `selectText` for the exact phrase the narrator names, or omit `text` to select the matched element. Its selection stays visible for `duration` (2000 ms by default). Use `copyText` only when a later action needs the clipboard.

`markText` adds display-only emphasis when narration names text; it leaves browser selection and clipboard unchanged. Its `selector` must match one visible element. Optional nonempty `text` marks that exact phrase; omit it to mark the full block. Keep the whole block in frame; only visible rows are marked, with wrapped lines receiving separate marks. `duration` defaults to 2500 ms for the sweep, hold, and fade and scales with playback speed. `at` sets the action start.

`highlight` circles one visible target with the drawn cursor, leaving a fading trail while the real mouse stays parked. Use the default `shape: outline` for broad results or areas. Use `shape: ring` for compact controls. Choose a selector that matches one element. `duration` defaults to 2000 ms and covers the gesture and fade. It scales with playback speed. Set `at` to align it with narration.

Use `cursorLoader` on the visible tab during a brief wait with the app’s progress in view. The drawn cursor makes one loop and returns to its starting position while the mouse stays parked. Use `pattern: circle` for a turning arrow or `pattern: infinity` for a figure eight with a fading trail.

## Rehearse and record

Run the commands from the repository root. Use the [runnable sample](../../../scenarios/sample-demo.yaml) for YAML syntax and the [scenario schema](../../../schemas/scenario.schema.json) for supported actions.

1. **Prepare a repeatable take.** Sign in and clear first-run prompts off camera. Use a disposable target or intercept writes during rehearsal. `--preview` skips video recording and still executes browser actions, including Save. If sign-in, a popup, or terminal input needs behavior outside the YAML scenario, use a small adapter or capture that segment separately.
2. **Validate the YAML.** Run `node dist/cli.js validate scenarios/my-demo.yaml`. Check the selectors, clipboard target, and resulting UI state in a browser preview.
3. **Rehearse the timing.** Run `node dist/cli.js scenarios/my-demo.yaml --preview --speed 2.0` for a quick interaction check. Use `--step` to inspect actions one at a time. With `config.narration` set, run `node dist/cli.js scenarios/my-demo.yaml --preview --listen` at normal speed. `at` sets the target start of a step. Schedule the visual action early enough for cursor travel and UI response to finish before the narrator names its target. Set `selectText` duration to cover the phrase. For `highlight`, duration covers its cursor gesture and trail fade.
4. **Record the take.** Run `node dist/cli.js scenarios/my-demo.yaml --out demo.mp4`. Keep the Chromium window unobstructed during macOS screen capture. The narration mux extends the shorter track at the end with silence or a held frame. Time individual actions in YAML or during editing. Use `snapshot` for separate screenshots of key states.

## Review the export and retake

- Enlarge text in the app or terminal where possible. Frame the browser or crop the shot so the full value, confirmation, or output fits. Check the exact field being narrated before adding a highlight.
- Watch the export at the intended size. At key cues, check the selection, pasted value, confirmation, and downstream result. For narrated or edited demos, check the audio against the visible actions and verify the decoded endpoints and joins.
- Keep raw footage and cue times through review. Retake the smallest section that fixes the issue and reuse approved material where it still fits. Recapture the full action sequence when a local cut would break the connection between the action and its result.
- If a recording run fails, use the last `[Step n/N] action` and error in the log with the `Partial recording saved for diagnostics` path. Inspect that clip around the failed action and compare its frames with the scenario's `at` anchors and narration cue to locate the break.
- Make a short retake scenario with the tabs and steps needed for that segment. Include navigation, setup, and `copyText` steps that restore a known starting state and populate the clipboard. Rebase each `at` anchor to the retake timeline by subtracting the segment's original start time and allowing for added lead-in steps. The first timed cue may be later than `0:00`.
- Validate and rehearse the retake, then record it to a separate output file:
  ```sh
  node dist/cli.js validate scenarios/retake.yaml
  node dist/cli.js scenarios/retake.yaml --preview
  node dist/cli.js scenarios/retake.yaml --out retake.mp4
  ```
  Set `config.narration` to a matching segment excerpt when checking timing with `--preview --listen`. Caster starts that file at its beginning and recording muxes it into the output, padding the shorter track. Omit `config.narration` when the original narration will remain in the later edit.
