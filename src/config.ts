import { z, ZodError } from 'zod';
import yaml from 'yaml';
import fs from 'node:fs';
import path from 'node:path';
import { zodToJsonSchema } from 'zod-to-json-schema';

export const ActionGotoSchema = z.object({
  action: z.literal('goto'),
  tab: z.string(),
  url: z.string().url(),
  at: z.string().optional()
});

export const ActionScrollSchema = z.object({
  action: z.literal('scroll'),
  tab: z.string(),
  direction: z.enum(['up', 'down']),
  amount: z.number().positive(),
  duration: z.number().positive().default(1000),
  at: z.string().optional()
});

export const ActionClickSchema = z.object({
  action: z.literal('click'),
  tab: z.string(),
  selector: z.string(),
  at: z.string().optional()
});

export const ActionTypeSchema = z.object({
  action: z.literal('type'),
  tab: z.string(),
  selector: z.string(),
  text: z.string(),
  delay: z.number().positive().default(80),
  at: z.string().optional()
});

export const ActionCopyTextSchema = z.object({
  action: z.literal('copyText'),
  tab: z.string(),
  selector: z.string(),
  at: z.string().optional()
});

export const ActionSelectTextSchema = z.object({
  action: z.literal('selectText'),
  tab: z.string(),
  selector: z.string().min(1),
  text: z.string().min(1).optional(),
  duration: z.number().finite().positive().default(2000),
  at: z.string().optional()
});

export const ActionMarkTextSchema = z.object({
  action: z.literal('markText'),
  tab: z.string(),
  selector: z.string().min(1),
  text: z.string().min(1).optional(),
  duration: z.number().finite().positive().default(2500),
  at: z.string().optional()
});

export const ActionHighlightSchema = z.object({
  action: z.literal('highlight'),
  tab: z.string(),
  selector: z.string().min(1),
  shape: z.enum(['outline', 'ring']).default('outline'),
  duration: z.number().finite().positive().default(2000),
  at: z.string().optional()
});

export const ActionCursorLoaderSchema = z.object({
  action: z.literal('cursorLoader'),
  tab: z.string(),
  pattern: z.enum(['circle', 'infinity']).default('circle'),
  duration: z.number().finite().positive().default(1400),
  at: z.string().optional()
});

export const ActionPasteTextSchema = z.object({
  action: z.literal('pasteText'),
  tab: z.string(),
  selector: z.string(),
  text: z.string().default('{clipboard}'),
  at: z.string().optional()
});

export const ActionSwitchTabSchema = z.object({
  action: z.literal('switchTab'),
  targetTab: z.string(),
  at: z.string().optional()
});

export const ActionPauseSchema = z.object({
  action: z.literal('pause'),
  duration: z.number().positive(),
  tab: z.string().optional(),
  selector: z.string().optional(),
  at: z.string().optional()
});

export const ActionHoverSchema = z.object({
  action: z.literal('hover'),
  tab: z.string(),
  selector: z.string(),
  duration: z.number().positive().default(2000),
  at: z.string().optional()
});

export const ActionSnapshotSchema = z.object({
  action: z.literal('snapshot'),
  name: z.string(),
  tab: z.string().optional(),
  fullPage: z.boolean().default(false),
  at: z.string().optional()
});

export const StepSchema = z.discriminatedUnion('action', [
  ActionGotoSchema,
  ActionScrollSchema,
  ActionClickSchema,
  ActionTypeSchema,
  ActionCopyTextSchema,
  ActionSelectTextSchema,
  ActionMarkTextSchema,
  ActionHighlightSchema,
  ActionCursorLoaderSchema,
  ActionPasteTextSchema,
  ActionSwitchTabSchema,
  ActionPauseSchema,
  ActionHoverSchema,
  ActionSnapshotSchema
]);

export const ScenarioConfigSchema = z.object({
  window: z.object({
    width: z.number().default(1920),
    height: z.number().default(1080)
  }).default({ width: 1920, height: 1080 }),
  record: z.boolean().default(true),
  output: z.string().default('demo.mp4'),
  narration: z.string().optional()
}).default({
  window: { width: 1920, height: 1080 },
  record: true,
  output: 'demo.mp4'
});

export const ScenarioTabSchema = z.object({
  id: z.string(),
  url: z.string().url()
});

export const ScenarioSchema = z.object({
  version: z.string().default('1.0'),
  config: ScenarioConfigSchema,
  tabs: z.array(ScenarioTabSchema).min(1),
  steps: z.array(StepSchema).min(1)
});

export type Scenario = z.infer<typeof ScenarioSchema>;
export type Step = z.infer<typeof StepSchema>;
export type ActionGoto = z.infer<typeof ActionGotoSchema>;
export type ActionScroll = z.infer<typeof ActionScrollSchema>;
export type ActionClick = z.infer<typeof ActionClickSchema>;
export type ActionType = z.infer<typeof ActionTypeSchema>;
export type ActionCopyText = z.infer<typeof ActionCopyTextSchema>;
export type ActionSelectText = z.infer<typeof ActionSelectTextSchema>;
export type ActionMarkText = z.infer<typeof ActionMarkTextSchema>;
export type ActionHighlight = z.infer<typeof ActionHighlightSchema>;
export type ActionCursorLoader = z.infer<typeof ActionCursorLoaderSchema>;
export type ActionPasteText = z.infer<typeof ActionPasteTextSchema>;
export type ActionSwitchTab = z.infer<typeof ActionSwitchTabSchema>;
export type ActionPause = z.infer<typeof ActionPauseSchema>;
export type ActionHover = z.infer<typeof ActionHoverSchema>;
export type ActionSnapshot = z.infer<typeof ActionSnapshotSchema>;

/**
 * Parses time anchor strings into numerical seconds.
 * Supports "M:SS" (e.g. "0:25" -> 25, "1:30" -> 90) or plain seconds ("45.5" -> 45.5).
 */
export function parseTimeAnchor(anchor?: string): number | null {
  if (!anchor) return null;
  const parts = anchor.split(':');
  if (parts.length === 2) {
    const minutes = parseInt(parts[0], 10);
    const seconds = parseFloat(parts[1]);
    if (!isNaN(minutes) && !isNaN(seconds)) {
      return minutes * 60 + seconds;
    }
  }
  const val = parseFloat(anchor);
  return isNaN(val) ? null : val;
}

/**
 * Interpolates environment variables into YAML text.
 * Matches `${VAR}`. Supports escaping via `\${VAR}` to preserve literal text.
 * Throws an explicit error if a referenced environment variable is missing.
 */
export function interpolateEnv(text: string): string {
  return text
    .replace(/(^|[^\\])\$\{([A-Za-z0-9_]+)\}/g, (_match, prefix, varName) => {
      const val = process.env[varName];
      if (val === undefined) {
        throw new Error(`Missing required environment variable: \${${varName}}`);
      }
      return prefix + val;
    })
    .replace(/\\(\$\{([A-Za-z0-9_]+)\})/g, '$1');
}

/**
 * Parses, interpolates, and validates a YAML scenario definition.
 */
export function parseScenario(yamlString: string): Scenario {
  const interpolated = interpolateEnv(yamlString);
  const rawData = yaml.parse(interpolated);
  return ScenarioSchema.parse(rawData);
}

export interface ValidationResult {
  valid: boolean;
  errors?: string[];
  scenario?: Scenario;
}

/**
 * Validates scenario YAML content and returns formatted diagnostics without throwing.
 */
export function validateScenario(yamlString: string): ValidationResult {
  let interpolated: string;
  try {
    interpolated = interpolateEnv(yamlString);
  } catch (err: any) {
    return {
      valid: false,
      errors: [err.message]
    };
  }

  let rawData: unknown;
  try {
    rawData = yaml.parse(interpolated);
  } catch (err: any) {
    return {
      valid: false,
      errors: [`YAML Syntax Error: ${err.message}`]
    };
  }

  const result = ScenarioSchema.safeParse(rawData);
  if (!result.success) {
    const errors = result.error.errors.map((issue) => {
      const fieldPath = issue.path.length > 0 ? issue.path.join('.') : 'root';
      return `${fieldPath}: ${issue.message}`;
    });
    return {
      valid: false,
      errors
    };
  }

  return {
    valid: true,
    scenario: result.data
  };
}

/**
 * Validates a scenario YAML file on disk and returns formatted diagnostics.
 */
export function validateScenarioFile(filePath: string): ValidationResult {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    return {
      valid: false,
      errors: [`Scenario file not found: ${resolved}`]
    };
  }

  try {
    const content = fs.readFileSync(resolved, 'utf8');
    return validateScenario(content);
  } catch (err: any) {
    return {
      valid: false,
      errors: [`Failed to read file ${resolved}: ${err.message}`]
    };
  }
}

/**
 * Exports the canonical JSON Schema for scenario YAML files.
 */
export function getScenarioJsonSchema(): Record<string, unknown> {
  return zodToJsonSchema(ScenarioSchema, {
    $refStrategy: 'none'
  }) as Record<string, unknown>;
}
