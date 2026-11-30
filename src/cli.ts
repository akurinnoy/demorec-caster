#!/usr/bin/env node
import { Command } from 'commander';
import fs from 'node:fs';
import path from 'node:path';
import { runScenario } from './runner.js';
import { validateScenarioFile, getScenarioJsonSchema } from './config.js';

const program = new Command();

program
  .name('demorec-caster')
  .description('Generate human-paced demonstration screencasts from YAML scenarios')
  .version('0.1.0');

// Default "run" command
program
  .command('run <scenario>', { isDefault: true })
  .description('Execute a scenario demonstration recording or preview')
  .option('-o, --out <file>', 'Output MP4 video file path')
  .option('--no-record', 'Execute in visual preview mode without recording')
  .option('-p, --preview', 'Alias for --no-record')
  .option('-s, --speed <factor>', 'Playback speed multiplier (e.g. 1.5, 2.0, 0.5)', parseFloat, 1.0)
  .option('--headless', 'Run in headless browser mode (disables screen recording)')
  .option('--step', 'Pause before each step for interactive inspection')
  .option('-l, --listen', 'Play narration audio through speakers during preview run')
  .option('--snapshot-dir <dir>', 'Directory to save snapshot images (default: ./snapshots)')
  .option('--menu-bar-offset <offset>', 'macOS menu bar pixel offset (default: 25)', parseInt)
  .action(async (scenarioPath: string, options: { out?: string; record?: boolean; noRecord?: boolean; preview?: boolean; speed?: number; headless?: boolean; step?: boolean; listen?: boolean; snapshotDir?: string; menuBarOffset?: number }) => {
    try {
      await runScenario(scenarioPath, options);
    } catch (err: any) {
      process.exit(1);
    }
  });

// "validate" command for AI agents and CI checks
program
  .command('validate <scenario>')
  .description('Validate a scenario YAML file against the schema without launching a browser')
  .option('--json', 'Output validation diagnostics in JSON format')
  .action((scenarioPath: string, options: { json?: boolean }) => {
    const result = validateScenarioFile(scenarioPath);

    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.valid) {
      console.log(`✔ Scenario is valid: ${scenarioPath}`);
    } else {
      console.error(`✖ Scenario validation failed for ${scenarioPath}:`);
      for (const err of result.errors ?? []) {
        console.error(`  - ${err}`);
      }
    }

    if (!result.valid) {
      process.exit(1);
    }
  });

// "schema" command to print or export JSON Schema
program
  .command('schema')
  .description('Print or export the canonical JSON Schema for scenario YAML files')
  .option('-o, --out <file>', 'Write JSON Schema to a file')
  .action((options: { out?: string }) => {
    const jsonSchema = getScenarioJsonSchema();
    const formatted = JSON.stringify(jsonSchema, null, 2);

    if (options.out) {
      const outPath = path.resolve(options.out);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, formatted, 'utf8');
      console.log(`✔ JSON Schema written to: ${outPath}`);
    } else {
      console.log(formatted);
    }
  });

program.parse();
