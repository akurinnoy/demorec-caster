# Development instructions

## Baseline

- Use Node.js 20+, matching the locked Playwright engine.
- Keep browser fixtures deterministic and local. Keep credentials, private drafts, and generated recordings or screenshots out of committed files.
- Preserve EPL-2.0 and retain source, license, and attribution details for third-party assets.
- Keep the two authoring skills aligned for demo planning, rehearsal, and retakes. [Codex](skills/demorec-caster/SKILL.md) · [Gemini](.gemini/skills/demorec-caster/SKILL.md)
- When delegating, assign bounded tasks with separate file ownership. Review the integrated diff and verify the normal CLI flow yourself.

## Scenario changes

- A YAML action change usually touches its Zod schema and type in `src/config.ts`, dispatch in `src/runner.ts`, `schemas/scenario.schema.json`, and focused tests under `tests/`.
- For user-facing action or authoring changes, update `README.md` and both skill copies. Keep relative links correct for each location.
- Rebuild before using `dist/cli.js`. Regenerate the checked-in schema with `node dist/cli.js schema -o schemas/scenario.schema.json`.
- Use focused tests that assert behavior and geometry on representative fixtures.

## Browser behavior

- Playwright serializes `page.evaluate` and related callbacks into the browser. Keep them self-contained and pass external values as serializable arguments. Check for tsx-generated `__name` references when a callback fails in development mode.
- When changing a browser callback, exercise both the compiled CLI and `npm run dev` against a local fixture.
- For visual cue changes, inspect recorded frames at approach, sweep, hold, fade, and cleanup. Check inline and wrapped text geometry or viewport edges when relevant.
- Keep the final WAAPI cursor keyframe at offset `1`. A four-line sweep once rounded below `1` and snapped during the hold.
- Use `CURSOR_HOTSPOT` for cursor placement. Scale cue timing with scenario speed and account for approach time because `at` anchors the action's start. Remove overlays and animations on completion and failure. Check that display-only cues preserve selection and clipboard, and check for hover effects when the approach moves the Playwright mouse.
- `switchTab` glides to the viewport's top edge at an x estimated from the target tab's order and window width, shows a wide press ripple under the target tab, fades out as the tab comes forward, then fades back in at the same x under that tab. Keep viewport coordinates, native Chrome tab geometry, and screen capture coordinates distinct when testing transitions.
- `--preview` and `--headless` still execute actions, including writes. Use a local fixture or disposable target. CLI validation checks YAML. Preview checks selectors and behavior. Inspect recorded video frames to verify visible output.
- For a failed take, inspect logs and frames, then retry the smallest affected beat with a specific fix. If that targeted retry fails, report what was checked and any remaining evidence gaps. Follow the authoring skills for setup and timing.

## Local commands

Run these commands from the repository root. Build before using `dist/cli.js`.

```sh
npm ci
npm exec -- playwright install chromium
npm run build
npm test
node dist/cli.js validate scenarios/sample-demo.yaml
npm run dev -- scenarios/sample-demo.yaml --preview --headless --speed 2
node dist/cli.js scenarios/sample-demo.yaml --preview --headless --speed 2
node dist/cli.js schema -o schemas/scenario.schema.json
```

Actual screen capture requires macOS, FFmpeg, and Screen Recording permission for the terminal.
