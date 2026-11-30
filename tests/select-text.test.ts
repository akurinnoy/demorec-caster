import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserManager } from '../src/browser.js';
import { selectText } from '../src/select-text.js';

describe('selectText', () => {
  let manager: BrowserManager;
  let nextTab = 0;

  beforeAll(async () => {
    manager = new BrowserManager();
    await manager.launch({ width: 1280, height: 720, headless: true });
  });

  afterAll(async () => {
    await manager.close();
  });

  async function openPage(html: string) {
    return manager.openTab(
      `select-text-${nextTab++}`,
      `data:text/html,${encodeURIComponent(html)}`
    );
  }

  it('reveals an offscreen element, selects all its contents during the hold, then clears selection', async () => {
    const handle = await openPage(`
      <html><body>
        <div id="target" style="margin-top: 1100px">An <code>init container</code> is ready.</div>
      </body></html>
    `);

    const selection = selectText(handle, { selector: '#target', duration: 250 }, 1);
    await handle.page.waitForFunction(() => window.getSelection()?.toString() === 'An init container is ready.');

    expect(await handle.page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(await handle.page.evaluate(() => window.getSelection()?.toString())).toBe('An init container is ready.');
    await selection;
    expect(await handle.page.evaluate(() => window.getSelection()?.rangeCount)).toBe(0);
  });

  it('selects one exact substring spanning inline elements and clears it after the hold', async () => {
    const handle = await openPage('<p id="target">An <code>init container</code> is ready.</p>');

    const selection = selectText(handle, { selector: '#target', text: 'An init container', duration: 250 }, 1);
    await handle.page.waitForFunction(() => window.getSelection()?.toString() === 'An init container');

    expect(await handle.page.evaluate(() => window.getSelection()?.toString())).toBe('An init container');
    await selection;
    expect(await handle.page.evaluate(() => window.getSelection()?.rangeCount)).toBe(0);
  });

  it('selects text starting at an inline boundary without writing to the clipboard', async () => {
    const handle = await openPage('<p id="target">An <code>init container</code> is ready.</p>');
    await handle.page.evaluate(() => {
      (window as any).__clipboardWrites = 0;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async () => { (window as any).__clipboardWrites++; } }
      });
    });

    const result = selectText(handle, { selector: '#target', text: 'init container', duration: 250 }, 1)
      .then(() => null, (error) => error as Error);
    const selected = handle.page.waitForFunction(
      () => window.getSelection()?.toString() === 'init container',
      undefined,
      { timeout: 3000 }
    ).then(() => true);
    const selectionState = await Promise.race([selected, result.then((error) => error ?? false)]);

    expect(selectionState).toBe(true);
    expect(await handle.page.evaluate(() => window.getSelection()?.toString())).toBe('init container');
    expect(await result).toBeNull();
    expect(await handle.page.evaluate(() => (window as any).__clipboardWrites)).toBe(0);
    expect(await handle.page.evaluate(() => window.getSelection()?.rangeCount)).toBe(0);
  });

  it('reports missing or ambiguous selectors and text clearly', async () => {
    const handle = await openPage(`
      <div class="duplicate">same phrase</div>
      <div class="duplicate">same phrase</div>
      <p id="repeated">unique phrase, then unique phrase</p>
    `);

    await expect(selectText(handle, { selector: '#missing', duration: 0 }, 1))
      .rejects.toThrow('No element matches selector "#missing".');
    await expect(selectText(handle, { selector: '.duplicate', duration: 0 }, 1))
      .rejects.toThrow('Selector ".duplicate" matched 2 elements; expected one.');
    await expect(selectText(handle, { selector: '#repeated', text: 'absent', duration: 0 }, 1))
      .rejects.toThrow('Text "absent" was not found inside selector "#repeated".');
    await expect(selectText(handle, { selector: '#repeated', text: 'unique phrase', duration: 0 }, 1))
      .rejects.toThrow('Text "unique phrase" occurs more than once inside selector "#repeated".');
  });

  it('ignores hidden text duplicates when resolving an exact substring', async () => {
    const handle = await openPage(`
      <style>.responsive-hidden { display: none; }</style>
      <p id="target">Target phrase <span hidden>Target phrase</span>
        <span class="responsive-hidden">Target phrase</span>
      </p>
    `);
    const result = selectText(handle, { selector: '#target', text: 'Target phrase', duration: 250 }, 1)
      .then(() => null, (error) => error as Error);
    const selected = handle.page.waitForFunction(
      () => window.getSelection()?.toString() === 'Target phrase',
      undefined,
      { timeout: 3000 }
    ).then(() => true);
    const selectionState = await Promise.race([selected, result.then((error) => error ?? false)]);

    expect(selectionState).toBe(true);
    expect(await handle.page.evaluate(() => window.getSelection()?.toString())).toBe('Target phrase');
    expect(await result).toBeNull();
    expect(await handle.page.evaluate(() => window.getSelection()?.rangeCount)).toBe(0);
  });
});
