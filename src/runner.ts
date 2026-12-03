import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawn, type ChildProcess } from 'node:child_process';
import { parseScenario, parseTimeAnchor, type Step } from './config.js';
import { BrowserManager } from './browser.js';
import { highlight } from './highlight.js';
import { ScreenRecorder } from './recorder.js';
import { markText } from './mark-text.js';
import { selectText } from './select-text.js';

export interface RunOptions {
  out?: string;
  record?: boolean;
  noRecord?: boolean;
  preview?: boolean;
  speed?: number;
  headless?: boolean;
  step?: boolean;
  listen?: boolean;
  snapshotDir?: string;
  menuBarOffset?: number;
}

/**
 * Executes a complete demonstration scenario in a single pass.
 */
export async function runScenario(scenarioPath: string, options: RunOptions = {}): Promise<string> {
  const absolutePath = path.resolve(scenarioPath);
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Scenario file not found: ${absolutePath}`);
  }

  const rawYaml = fs.readFileSync(absolutePath, 'utf8');
  const scenario = parseScenario(rawYaml);

  const isHeadless = options.headless === true;
  const shouldRecord =
    !isHeadless &&
    options.record !== false &&
    options.noRecord !== true &&
    options.preview !== true &&
    scenario.config.record;
  const speed = options.speed && options.speed > 0 ? options.speed : 1.0;
  const snapshotDir = path.resolve(options.snapshotDir || './snapshots');
  const outputPath = path.resolve(options.out || scenario.config.output || 'demo.mp4');
  const tempVideoPath = path.resolve(
    path.dirname(outputPath),
    `temp_${Date.now()}_${path.basename(outputPath)}`
  );

  const recorder = new ScreenRecorder();
  const browser = new BrowserManager();
  const menuBarOffset = options.menuBarOffset ?? 25;

  let recordingStarted = false;
  let audioPlayerProcess: ChildProcess | null = null;

  try {
    if (shouldRecord) {
      console.log('▶ Probing macOS screen recording device & permissions...');
      await recorder.preflightCheck();
    }

    console.log(`▶ Launching Chromium (${scenario.config.window.width}x${scenario.config.window.height}${isHeadless ? ' [Headless]' : ''})...`);
    await browser.launch({
      width: scenario.config.window.width,
      height: scenario.config.window.height,
      menuBarOffset,
      headless: isHeadless
    });

    console.log('▶ Initializing scenario tabs...');
    for (const tab of scenario.tabs) {
      console.log(`  - Tab [${tab.id}]: ${tab.url}`);
      await browser.openTab(tab.id, tab.url);
    }

    // Ensure first tab is in front
    if (scenario.tabs.length > 0) {
      await browser.switchTab(scenario.tabs[0].id, speed);
    }

    if (shouldRecord) {
      const bounds = await browser.getWindowBounds();
      console.log(`▶ Starting Screen Recorder (Cropping window at ${bounds.x},${bounds.y} ${bounds.width}x${bounds.height})...`);
      await recorder.start({
        outputPath: tempVideoPath,
        cropX: bounds.x,
        cropY: bounds.y,
        width: bounds.width,
        height: bounds.height
      });
      recordingStarted = true;
    }

    // Pre-roll settling pause for clean video start
    await new Promise((r) => setTimeout(r, Math.round(300 / speed)));
    const masterClockStart = performance.now();

    if (options.listen && scenario.config.narration) {
      const narrationPath = path.resolve(path.dirname(absolutePath), scenario.config.narration);
      if (fs.existsSync(narrationPath)) {
        console.log(`▶ 🔊 Playing narration audio through speakers: ${path.basename(narrationPath)}...`);
        audioPlayerProcess = spawn('afplay', [narrationPath], { stdio: 'ignore' });
      } else {
        console.warn(`  [WARN] Narration file for --listen not found: ${narrationPath}`);
      }
    }

    console.log(`▶ Executing ${scenario.steps.length} scenario steps (speed: ${speed}x)...`);

    for (let i = 0; i < scenario.steps.length; i++) {
      const step: Step = scenario.steps[i];
      const stepNum = i + 1;

      // Handle Timeline Cue Anchors (scaled by playback speed)
      if (step.at) {
        const rawTargetSeconds = parseTimeAnchor(step.at);
        if (rawTargetSeconds !== null) {
          const targetSeconds = rawTargetSeconds / speed;
          const elapsed = (performance.now() - masterClockStart) / 1000;
          const delta = targetSeconds - elapsed;

          if (delta > 0) {
            // Elastic reading pause until audio cue
            const active = browser.getActive();
            await active.cursor.hover(undefined, Math.round(delta * 1000), 1.0);
          } else if (delta < -0.5) {
            console.warn(
              `  [WARN] Step ${stepNum} (${step.action}) triggered at ${elapsed.toFixed(1)}s (+${(-delta).toFixed(1)}s behind cue ${step.at})`
            );
          }
        }
      }

      if (options.step) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        const targetDesc = (step as any).selector ? `selector="${(step as any).selector}"` : (step as any).targetTab ? `targetTab="${(step as any).targetTab}"` : '';
        const answer = await rl.question(
          `  ⏸ [Step ${stepNum}/${scenario.steps.length}] ${step.action} ${targetDesc} [Enter=proceed, q=abort]: `
        );
        rl.close();
        if (answer.trim().toLowerCase() === 'q') {
          console.log('▶ Aborted by user in step mode.');
          break;
        }
      }

      console.log(`  [Step ${stepNum}/${scenario.steps.length}] ${step.action}...`);
      await executeStep(step, browser, speed, snapshotDir);
    }

    // Post-roll hold
    await new Promise((r) => setTimeout(r, Math.round(400 / speed)));

    if (shouldRecord && recordingStarted) {
      console.log('▶ Finalizing video capture...');
      await recorder.stop();

      if (scenario.config.narration) {
        const narrationPath = path.resolve(path.dirname(absolutePath), scenario.config.narration);
        if (fs.existsSync(narrationPath)) {
          console.log(`▶ Muxing narration track: ${path.basename(narrationPath)}...`);
          await recorder.muxNarration(tempVideoPath, narrationPath, outputPath);
          try {
            fs.unlinkSync(tempVideoPath);
          } catch {}
        } else {
          console.warn(`Narration file not found: ${narrationPath}. Preserving raw video.`);
          fs.renameSync(tempVideoPath, outputPath);
        }
      } else {
        fs.renameSync(tempVideoPath, outputPath);
      }

      console.log(`✔ Finished! Demonstration video saved to:\n  ${outputPath}`);
    } else {
      console.log('✔ Scenario execution completed (Dry-run preview mode).');
    }

    return outputPath;
  } catch (err: any) {
    console.error(`✖ Execution failed during scenario: ${err.message}`);

    // Graceful teardown
    if (recordingStarted) {
      try {
        await recorder.stop();
        if (fs.existsSync(tempVideoPath)) {
          console.log(`  (Partial recording saved for diagnostics: ${tempVideoPath})`);
        }
      } catch {}
    }
    throw err;
  } finally {
    if (audioPlayerProcess && audioPlayerProcess.exitCode === null) {
      try {
        audioPlayerProcess.kill();
      } catch {}
    }
    await browser.close();
  }
}

/**
 * Dispatches an individual scenario step to the browser and virtual cursor.
 */
async function executeStep(step: Step, browser: BrowserManager, speed = 1.0, snapshotDir = './snapshots'): Promise<void> {
  switch (step.action) {
    case 'goto': {
      const handle = browser.tabs.get(step.tab);
      if (!handle) throw new Error(`Tab "${step.tab}" not found.`);
      await handle.page.goto(step.url, { waitUntil: 'domcontentloaded' });
      break;
    }

    case 'scroll': {
      const handle = browser.tabs.get(step.tab);
      if (!handle) throw new Error(`Tab "${step.tab}" not found.`);

      const totalDelta = step.direction === 'down' ? step.amount : -step.amount;
      const duration = Math.max(50, Math.round((step.duration ?? 1000) / speed));
      const steps = Math.max(1, Math.round(duration / 16));
      const deltaPerStep = totalDelta / steps;

      try {
        await handle.cursor.scrollCue(true);
        for (let s = 0; s < steps; s++) {
          await handle.page.mouse.wheel(0, deltaPerStep);
          await handle.page.waitForTimeout(16);
        }
      } finally {
        await handle.cursor.scrollCue(false);
      }
      break;
    }

    case 'click': {
      const handle = browser.tabs.get(step.tab);
      if (!handle) throw new Error(`Tab "${step.tab}" not found.`);
      await handle.cursor.click(step.selector, speed);
      break;
    }

    case 'type': {
      const handle = browser.tabs.get(step.tab);
      if (!handle) throw new Error(`Tab "${step.tab}" not found.`);
      await handle.cursor.click(step.selector, speed);
      const effectiveDelay = Math.max(10, Math.round((step.delay ?? 80) / speed));
      await handle.page.keyboard.type(step.text, { delay: effectiveDelay });
      break;
    }

    case 'copyText': {
      const handle = browser.tabs.get(step.tab);
      if (!handle) throw new Error(`Tab "${step.tab}" not found.`);

      // Move cursor to element and visually highlight text range
      await handle.cursor.hover(step.selector, Math.round(400 / speed), speed);
      const copiedText = await handle.page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return '';
        const range = document.createRange();
        range.selectNodeContents(el);
        const selObj = window.getSelection();
        selObj?.removeAllRanges();
        selObj?.addRange(range);
        return el.textContent || '';
      }, step.selector);

      browser.clipboardText = copiedText.trim();
      await handle.page.evaluate((text) => navigator.clipboard.writeText(text), browser.clipboardText);
      await handle.page.waitForTimeout(Math.round(400 / speed));
      break;
    }

    case 'selectText':
    case 'markText':
    case 'highlight': {
      const handle = browser.tabs.get(step.tab);
      if (!handle) throw new Error(`Tab "${step.tab}" not found.`);
      if (step.action === 'selectText') await selectText(handle, step, speed);
      else if (step.action === 'markText') await markText(handle, step, speed);
      else await highlight(handle, step, speed);
      break;
    }

    case 'cursorLoader': {
      const handle = browser.tabs.get(step.tab);
      if (!handle) throw new Error(`Tab "${step.tab}" not found.`);
      await handle.cursor.loader(step.pattern, step.duration, speed);
      break;
    }

    case 'pasteText': {
      const handle = browser.tabs.get(step.tab);
      if (!handle) throw new Error(`Tab "${step.tab}" not found.`);

      await handle.cursor.click(step.selector, speed);
      const textToPaste = step.text === '{clipboard}' ? browser.clipboardText : step.text;

      // Update clipboard and dispatch native Paste chord (Cmd+V on macOS)
      await handle.page.evaluate((text) => navigator.clipboard.writeText(text), textToPaste);
      await handle.page.keyboard.press('Meta+KeyV');
      await handle.page.waitForTimeout(Math.round(300 / speed));
      break;
    }

    case 'switchTab': {
      await browser.switchTab(step.targetTab, speed);
      break;
    }

    case 'pause': {
      const active = browser.getActive();
      await active.cursor.hover(step.selector, step.duration, speed);
      break;
    }

    case 'hover': {
      const handle = browser.tabs.get(step.tab);
      if (!handle) throw new Error(`Tab "${step.tab}" not found.`);
      await handle.cursor.hover(step.selector, step.duration ?? 2000, speed);
      break;
    }

    case 'snapshot': {
      const handle = step.tab ? browser.tabs.get(step.tab) : browser.getActive();
      if (!handle) throw new Error(`Tab "${step.tab || browser.activeTabId}" not found for snapshot.`);

      const fileName = step.name.endsWith('.png') ? step.name : `${step.name}.png`;
      const outPath = path.isAbsolute(fileName) ? fileName : path.join(snapshotDir, fileName);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });

      await handle.page.screenshot({ path: outPath, fullPage: step.fullPage ?? false });
      console.log(`  📷 Snapshot saved: ${path.relative(process.cwd(), outPath)}`);
      break;
    }
  }
}
