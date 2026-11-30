import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { parseScenario, parseTimeAnchor, interpolateEnv, validateScenario, validateScenarioFile, getScenarioJsonSchema } from '../src/config.js';

describe('Config & Schema Engine', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('parseTimeAnchor', () => {
    it('should parse "M:SS" format to seconds', () => {
      expect(parseTimeAnchor('0:25')).toBe(25);
      expect(parseTimeAnchor('1:30')).toBe(90);
      expect(parseTimeAnchor('02:15.5')).toBe(135.5);
    });

    it('should parse plain second strings', () => {
      expect(parseTimeAnchor('45')).toBe(45);
      expect(parseTimeAnchor('120.5')).toBe(120.5);
    });

    it('should return null for undefined or invalid inputs', () => {
      expect(parseTimeAnchor(undefined)).toBeNull();
      expect(parseTimeAnchor('')).toBeNull();
      expect(parseTimeAnchor('invalid')).toBeNull();
    });
  });

  describe('interpolateEnv', () => {
    it('should interpolate existing environment variables', () => {
      process.env.TEST_DOMAIN = 'docs.example.com';
      process.env.TEST_PORT = '8080';

      const input = 'url: https://${TEST_DOMAIN}:${TEST_PORT}/path';
      expect(interpolateEnv(input)).toBe('url: https://docs.example.com:8080/path');
    });

    it('should preserve escaped environment variables', () => {
      const input = 'pattern: \\${LITERAL_VALUE}';
      expect(interpolateEnv(input)).toBe('pattern: ${LITERAL_VALUE}');
    });

    it('should throw an error for missing environment variables', () => {
      delete process.env.MISSING_VAR;
      const input = 'token: ${MISSING_VAR}';
      expect(() => interpolateEnv(input)).toThrow(
        /Missing required environment variable: \${MISSING_VAR}/
      );
    });
  });

  describe('parseScenario', () => {
    it('should parse and validate a complete scenario YAML', () => {
      process.env.DOCS_URL = 'https://docs.example.com/guide';
      process.env.CONSOLE_URL = 'https://console.openshift.com';

      const yamlContent = `
version: "1.0"
config:
  window:
    width: 1920
    height: 1080
  record: true
  output: "openshift-demo.mp4"
  narration: "narration.m4a"

tabs:
  - id: docs
    url: "\${DOCS_URL}"
  - id: console
    url: "\${CONSOLE_URL}"

steps:
  - tab: docs
    action: goto
    url: "https://docs.example.com/guide"
    at: "0:00"

  - tab: docs
    action: scroll
    direction: down
    amount: 450
    duration: 1200

  - tab: docs
    action: copyText
    selector: "pre.config-block code"
    at: "0:25"

  - action: switchTab
    targetTab: console
    at: "0:40"

  - tab: console
    action: click
    selector: "button[data-test='import-yaml']"

  - tab: console
    action: pasteText
    selector: ".monaco-editor"
    text: "{clipboard}"

  - tab: console
    action: hover
    selector: ".co-m-status--running"
    duration: 3000
    at: "1:25"
`;

      const scenario = parseScenario(yamlContent);
      expect(scenario.version).toBe('1.0');
      expect(scenario.config.window.width).toBe(1920);
      expect(scenario.config.window.height).toBe(1080);
      expect(scenario.config.narration).toBe('narration.m4a');
      expect(scenario.tabs).toHaveLength(2);
      expect(scenario.tabs[0].url).toBe('https://docs.example.com/guide');
      expect(scenario.steps).toHaveLength(7);
      expect(scenario.steps[0].action).toBe('goto');
      expect(scenario.steps[3].action).toBe('switchTab');
    });

    it('should parse scenario with snapshot action', () => {
      const yamlContent = `
tabs:
  - id: docs
    url: "https://docs.example.com"
steps:
  - tab: docs
    action: snapshot
    name: "01-docs-home"
    fullPage: true
    at: "0:15"
`;
      const scenario = parseScenario(yamlContent);
      expect(scenario.steps[0].action).toBe('snapshot');
      if (scenario.steps[0].action === 'snapshot') {
        expect(scenario.steps[0].name).toBe('01-docs-home');
        expect(scenario.steps[0].fullPage).toBe(true);
        expect(scenario.steps[0].at).toBe('0:15');
      }
    });

    it('parses timed text selection and element highlights', () => {
      const scenario = parseScenario(`
tabs:
  - id: demo
    url: "https://example.com"
steps:
  - action: selectText
    tab: demo
    selector: "article p"
    text: "An init container"
    at: "0:15"
  - action: highlight
    tab: demo
    selector: "[role=status]"
    duration: 1200
`);
      expect(scenario.steps).toEqual([
        { action: 'selectText', tab: 'demo', selector: 'article p', text: 'An init container', at: '0:15', duration: 2000 },
        { action: 'highlight', tab: 'demo', selector: '[role=status]', shape: 'outline', duration: 1200 }
      ]);
    });

    it('parses display-only text marks with defaults and narration anchors', () => {
      const scenario = parseScenario([
        'tabs:',
        '  - id: demo',
        '    url: "https://example.com"',
        'steps:',
        '  - action: markText',
        '    tab: demo',
        '    selector: "article p"',
        '  - action: markText',
        '    tab: demo',
        '    selector: "article p"',
        '    text: "the exact phrase"',
        '    duration: 1800',
        '    at: "0:15"'
      ].join('\n'));

      expect(scenario.steps).toEqual([
        { action: 'markText', tab: 'demo', selector: 'article p', duration: 2500 },
        { action: 'markText', tab: 'demo', selector: 'article p', text: 'the exact phrase', duration: 1800, at: '0:15' }
      ]);
    });

    it.each([
      { name: 'empty selector', fields: "selector: ''", path: 'steps.0.selector' },
      { name: 'empty text', fields: "selector: 'article p', text: ''", path: 'steps.0.text' },
      { name: 'zero duration', fields: 'selector: "article p", duration: 0', path: 'steps.0.duration' },
      { name: 'infinite duration', fields: 'selector: "article p", duration: .inf', path: 'steps.0.duration' }
    ])('rejects invalid markText option: $name', ({ fields, path }) => {
      const result = validateScenario([
        'tabs:',
        '  - id: demo',
        '    url: "https://example.com"',
        'steps:',
        '  - { action: markText, tab: demo, ' + fields + ' }'
      ].join('\n'));
      expect(result.valid).toBe(false);
      expect(result.errors?.some((error) => error.startsWith(`${path}:`))).toBe(true);
    });

    it.each([
      'action: selectText, text: ""',
      'action: highlight, shape: freehand',
      'action: highlight, duration: 0'
    ])('rejects invalid visual cue options %s', (options) => {
      const result = validateScenario(`
tabs:
  - id: demo
    url: "https://example.com"
steps:
  - { tab: demo, selector: "main", ${options} }
`);
      expect(result.valid).toBe(false);
    });

    it('parses cursor loaders with defaults and a timed infinity loop', () => {
      const scenario = parseScenario(`
tabs:
  - id: demo
    url: "https://example.com"
steps:
  - { action: cursorLoader, tab: demo }
  - { action: cursorLoader, tab: demo, pattern: infinity, duration: 1700, at: "0:12" }
`);
      expect(scenario.steps).toEqual([
        { action: 'cursorLoader', tab: 'demo', pattern: 'circle', duration: 1400 },
        { action: 'cursorLoader', tab: 'demo', pattern: 'infinity', duration: 1700, at: '0:12' }
      ]);
    });

    it.each(['pattern: spiral', 'duration: 0', 'duration: .inf'])('rejects cursor loader option %s', (option) => {
      const result = validateScenario(`
tabs:
  - id: demo
    url: "https://example.com"
steps:
  - { action: cursorLoader, tab: demo, ${option} }
`);
      expect(result.valid).toBe(false);
    });

    it('should reject invalid action types with a validation error', () => {
      const invalidYaml = `
tabs:
  - id: docs
    url: "https://docs.example.com"
steps:
  - tab: docs
    action: nonExistentAction
    foo: bar
`;
      expect(() => parseScenario(invalidYaml)).toThrow();
    });

    it('should reject scenarios without tabs or steps', () => {
      const emptyYaml = `
tabs: []
steps: []
`;
      expect(() => parseScenario(emptyYaml)).toThrow();
    });
  });

  describe('validateScenario & validateScenarioFile', () => {
    it('should return valid: true for correct YAML', () => {
      const yaml = `
tabs:
  - id: home
    url: "https://example.com"
steps:
  - tab: home
    action: pause
    duration: 500
`;
      const res = validateScenario(yaml);
      expect(res.valid).toBe(true);
      expect(res.scenario?.steps[0].action).toBe('pause');
    });

    it('should return valid: false with structured errors for missing fields', () => {
      const invalid = `
tabs:
  - id: home
    url: "not-a-valid-url"
steps:
  - tab: home
    action: click
`;
      const res = validateScenario(invalid);
      expect(res.valid).toBe(false);
      expect(res.errors).toBeDefined();
      expect(res.errors?.some((e) => e.includes('url'))).toBe(true);
      expect(res.errors?.some((e) => e.includes('selector'))).toBe(true);
    });

    it('should validate file on disk', () => {
      const res = validateScenarioFile('scenarios/sample-demo.yaml');
      expect(res.valid).toBe(true);
    });

    it('should fail gracefully for non-existent file', () => {
      const res = validateScenarioFile('scenarios/does-not-exist.yaml');
      expect(res.valid).toBe(false);
      expect(res.errors?.[0]).toMatch(/Scenario file not found/);
    });
  });

  describe('getScenarioJsonSchema', () => {
    it('should generate valid JSON schema with definitions and properties', () => {
      const schema = getScenarioJsonSchema();
      expect(schema).toBeDefined();
      expect(schema.type).toBe('object');
      expect((schema as any).properties?.tabs).toBeDefined();
      expect((schema as any).properties?.steps).toBeDefined();
    });
  });
});
