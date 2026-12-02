# Contributing

## Prerequisites and setup

Use Node.js 20 or newer.
Run setup from the repository root:

```sh
npm ci
npm exec -- playwright install chromium
npm run build
```

Actual screen capture requires macOS, FFmpeg, and Screen Recording
permission for the terminal. Preview and headless runs do not record
the screen.

## Development loop

Run the test suite with `npm test`.
Run a scenario during development with:

```sh
npm run dev -- <scenario>
```

For example:

```sh
npm run dev -- scenarios/sample-demo.yaml --preview --headless
```

The dev command runs TypeScript through `tsx`.
Rebuild with `npm run build` before using the compiled CLI at
`dist/cli.js`.

After scenario schema changes, regenerate the checked-in JSON Schema:

```sh
node dist/cli.js schema -o schemas/scenario.schema.json
```

## Code map

[`src/cli.ts`](src/cli.ts) defines the CLI and its run, validate, and
schema commands. [`src/config.ts`](src/config.ts) parses YAML, validates
scenarios with Zod, and produces the JSON Schema. [`src/runner.ts`](src/runner.ts)
manages scenario execution and dispatches steps. [`src/browser.ts`](src/browser.ts)
manages Playwright tabs; [`src/cursor.ts`](src/cursor.ts) implements
cursor behavior. Action logic lives in [`src/highlight.ts`](src/highlight.ts),
[`src/select-text.ts`](src/select-text.ts), and [`src/mark-text.ts`](src/mark-text.ts),
with shared text-range logic in [`src/text-range.ts`](src/text-range.ts).
[`src/recorder.ts`](src/recorder.ts) handles macOS screen capture and
media processing. Tests in [`tests/`](tests/) cover configuration,
browser and cursor behavior, actions, and recording helpers.

## Adding or changing a scenario action

Keep the action definition, runtime behavior, schema, tests, and authoring
guidance in sync:

1. Add or update the action's Zod schema and inferred type in
   [`src/config.ts`](src/config.ts).
2. Add or update step dispatch in [`src/runner.ts`](src/runner.ts).
   Put substantial action behavior in an action module.
3. Regenerate [`schemas/scenario.schema.json`](schemas/scenario.schema.json)
   with the command above.
4. Add focused tests under [`tests/`](tests/) for behavior and
   representative geometry.
5. Update [`README.md`](README.md) and both authoring skills:
   [`skills/demorec-caster/SKILL.md`](skills/demorec-caster/SKILL.md) and
   [`.gemini/skills/demorec-caster/SKILL.md`](.gemini/skills/demorec-caster/SKILL.md).

## Browser callbacks

Playwright serializes `page.evaluate` callbacks into the browser.
Keep each callback self-contained and pass external values as
serializable arguments. Avoid references to tsx-generated `__name`
helpers inside callbacks.

When changing browser callback behavior, exercise it through both
`npm run dev` and the built `node dist/cli.js`, using a local fixture.
For Web Animations API (WAAPI) cursor motion, keep the final keyframe
offset at `1` to avoid a snap at the end.

## Tests and fixtures

Prefer focused tests that assert observable behavior and geometry on
representative cases. Keep browser fixtures deterministic and local;
avoid relying on remote sites or services.

Never commit credentials, private drafts, generated recordings, or
screenshots.

## Style and licensing

Keep changes small and consistent with the existing TypeScript patterns.
Avoid adding a dependency for a small feature that can use existing code
or platform APIs.

The project is licensed under [EPL-2.0](LICENSE). Preserve source,
license, and attribution details for third-party assets.
