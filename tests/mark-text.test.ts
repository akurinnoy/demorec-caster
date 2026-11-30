import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserManager } from '../src/browser.js';
import { CURSOR_HOTSPOT } from '../src/cursor.js';
import { markText } from '../src/mark-text.js';

const dataUrl = (html: string): string => `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;

describe('markText', () => {
  let manager: BrowserManager;
  let nextTab = 0;

  beforeAll(async () => {
    manager = new BrowserManager();
    await manager.launch({ width: 900, height: 600, headless: true });
  });

  afterAll(async () => {
    await manager.close();
  });

  async function openPage(html: string) {
    return manager.openTab(`mark-text-${nextTab++}`, dataUrl(html));
  }

  it('swipes a wrapped phrase across inline markup without changing the page selection or content', async () => {
    const handle = await openPage(`
      <p id="target" style="width: 190px; font: 20px/30px Arial">
        A naturally wrapped <strong>sentence crosses</strong> inline markup over several visual lines.
      </p>
      <p id="keep">Keep this separate selection.</p>
    `);
    await handle.page.evaluate(() => {
      const keep = document.querySelector('#keep')!.firstChild!;
      const range = document.createRange();
      range.setStart(keep, 0);
      range.setEnd(keep, 'Keep this separate selection.'.length);
      window.getSelection()!.addRange(range);
      (window as any).__inputEvents = 0;
      (window as any).__clipboardWrites = 0;
      for (const type of ['mousedown', 'mouseup', 'click', 'keydown', 'paste']) {
        window.addEventListener(type, () => (window as any).__inputEvents++);
      }
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async () => (window as any).__clipboardWrites++ }
      });
    });
    const originalText = await handle.page.locator('#target').textContent();

    const run = markText(
      handle,
      { selector: '#target', text: 'naturally wrapped sentence crosses inline markup over several', duration: 1200 },
      1
    );
    await handle.page.waitForFunction(() => document.querySelectorAll('[data-demorec-marker-line]').length > 1);
    const strokes = await handle.page.locator('[data-demorec-marker-line]').evaluateAll((lines) => lines.map((line) => {
      const rect = line.getBoundingClientRect();
      return { top: rect.top, height: rect.height, width: rect.width };
    }));
    const timing = await handle.page.evaluate(() => {
      const cursor = document.querySelector('#__demorec_cursor')!;
      const lines = Array.from(document.querySelectorAll('[data-demorec-marker-line]'));
      const cursorDuration = cursor.getAnimations()[0]?.effect?.getTiming().duration;
      const lineTimings = lines.map((line) => line.getAnimations()[0]?.effect?.getTiming());
      return {
        cursorDuration,
        lineDuration: lineTimings[0]?.duration,
        delays: lineTimings.map((item) => item?.delay ?? 0)
      };
    });

    expect(strokes.length).toBeGreaterThan(1);
    expect(new Set(strokes.map(({ top }) => Math.round(top))).size).toBe(strokes.length);
    expect(strokes.every(({ height, width }) => height <= 25 && width <= 190)).toBe(true);
    expect(timing.cursorDuration).toBeLessThan(1200 * 0.37 + 1);
    expect(timing.cursorDuration).toBeGreaterThan(1200 * 0.13 - 1);
    expect((timing.delays[1] - timing.delays[0] - Number(timing.lineDuration)) / Number(timing.cursorDuration))
      .toBeCloseTo(0.2 / (strokes.length - 1), 2);
    expect(await handle.page.evaluate(() => window.getSelection()?.toString())).toBe('Keep this separate selection.');
    expect(await handle.page.locator('#target').textContent()).toBe(originalText);
    expect(await handle.page.evaluate(() => (window as any).__inputEvents)).toBe(0);
    expect(await handle.page.evaluate(() => (window as any).__clipboardWrites)).toBe(0);

    await run;
    expect(await handle.page.locator('[data-demorec-marker-line]').count()).toBe(0);
    expect(await handle.page.evaluate(() => window.getSelection()?.toString())).toBe('Keep this separate selection.');
  });

  it('marks text-node lines in a syntax-highlighted block without painting the block box', async () => {
    const handle = await openPage(`
      <pre id="target" style="width: 320px; margin: 20px; font: 16px/24px monospace"><code>const <span>result</span> = <span>ready</span>;
console.<span>log</span>(<span>result</span>);
<span>return</span> result;</code></pre>
    `);

    const run = markText(handle, { selector: '#target', duration: 900 }, 1);
    await handle.page.waitForFunction(() => document.querySelectorAll('[data-demorec-marker-line]').length >= 3);
    const geometry = await handle.page.locator('[data-demorec-marker-line]').evaluateAll((lines) => lines.map((line) => {
      const rect = line.getBoundingClientRect();
      return { top: rect.top, height: rect.height, width: rect.width };
    }));

    expect(geometry.length).toBeGreaterThanOrEqual(3);
    expect(geometry.every(({ height, width }) => height <= 20 && width < 320)).toBe(true);
    await run;
    expect(await handle.page.locator('[data-demorec-marker-line]').count()).toBe(0);
  });

  it('limits strokes for a tall block to text within the viewport', async () => {
    const code = Array.from({ length: 40 }, (_, index) => `const line${index} = <span>ready</span>;`).join('\n');
    const handle = await openPage(`
      <pre id="target" style="width: 320px; margin: 20px; font: 16px/24px monospace">${code}</pre>
    `);

    const run = markText(handle, { selector: '#target', duration: 400 }, 1);
    await handle.page.waitForFunction(() => document.querySelectorAll('[data-demorec-marker-line]').length > 0);
    const geometry = await handle.page.locator('[data-demorec-marker-line]').evaluateAll((lines) => lines.map((line) => {
      const rect = line.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    }));

    expect(geometry.length).toBeLessThan(40);
    expect(geometry.every(({ top, bottom }) => top >= 0 && bottom <= 600)).toBe(true);
    await run;
  });

  it('keeps the cursor at the last line during the hold when timing rounds below one', async () => {
    const handle = await openPage('<pre id="target" style="margin: 20px; font: 16px/24px monospace">line one\nline two\nline three\nline four</pre>');
    const result = markText(handle, { selector: '#target', duration: 2500 }, 1)
      .then(() => null, (error) => error as Error);

    await handle.page.waitForFunction(() => {
      const marker = document.querySelector('#__demorec_marker');
      const cursor = document.querySelector('#__demorec_cursor');
      const fade = marker?.getAnimations()[0];
      const movement = cursor?.getAnimations()[0];
      return document.querySelectorAll('[data-demorec-marker-line]').length === 4
        && movement?.playState === 'finished'
        && typeof fade?.currentTime === 'number'
        && fade.currentTime < 100;
    });
    const position = await handle.page.evaluate((hotspot) => {
      const last = document.querySelectorAll('[data-demorec-marker-line]')[3].getBoundingClientRect();
      const cursor = document.querySelector('#__demorec_cursor')!.getBoundingClientRect();
      return {
        cursorX: cursor.left + hotspot.x,
        cursorY: cursor.top + hotspot.y,
        lastX: last.right,
        lastY: last.top + last.height / 2
      };
    }, CURSOR_HOTSPOT);

    expect(position.cursorX).toBeCloseTo(position.lastX, 1);
    expect(position.cursorY).toBeCloseTo(position.lastY, 1);
    expect(await result).toBeNull();
  });

  it('removes the overlay when an animation fails', async () => {
    const handle = await openPage('<p id="target">A short phrase to mark.</p>');
    await handle.page.evaluate(() => {
      (Element.prototype as any).animate = () => { throw new Error('animation failed'); };
    });

    await expect(markText(handle, { selector: '#target', duration: 100 }, 1)).rejects.toThrow('animation failed');
    expect(await handle.page.locator('[data-demorec-marker]').count()).toBe(0);
  });
});
