import type { TabHandle } from './browser.js';
import { resolveTextRange } from './text-range.js';

export async function selectText(
  handle: TabHandle,
  options: { selector: string; text?: string; duration: number },
  speed: number
): Promise<void> {
  const { selector, text, duration } = options;
  if (!selector.trim()) throw new Error('Selector must not be empty.');
  if (!Number.isFinite(duration) || duration < 0) {
    throw new Error('Selection duration must be a nonnegative number.');
  }
  if (text === '') throw new Error('Text to select must not be empty.');

  const locator = handle.page.locator(selector);
  let count: number;
  try {
    count = await locator.count();
  } catch (error) {
    throw new Error(`Invalid selector "${selector}": ${error instanceof Error ? error.message : String(error)}`);
  }
  if (count === 0) throw new Error(`No element matches selector "${selector}".`);
  if (count > 1) throw new Error(`Selector "${selector}" matched ${count} elements; expected one.`);
  if (!(await locator.isVisible())) throw new Error(`Element matching selector "${selector}" is not visible.`);
  await locator.scrollIntoViewIfNeeded();

  const range = await locator.evaluateHandle(resolveTextRange, { selector, text });

  let selected = false;
  try {
    const point = await range.evaluate((selectionRange) => {
      const rect = Array.from(selectionRange.getClientRects()).find((item) => item.width > 0 && item.height > 0)
        ?? selectionRange.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width, height: rect.height };
    });
    if (!point.width || !point.height || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      throw new Error(`Selector "${selector}" contains no visible text range to select.`);
    }

    await handle.cursor.glideTo(point.x, point.y, speed);

    await handle.page.evaluate((selectionRange) => {
      const selection = window.getSelection();
      if (!selection) throw new Error('The browser does not support text selection.');
      selection.removeAllRanges();
      selection.addRange(selectionRange);
    }, range);
    selected = true;

    const speedMultiplier = Number.isFinite(speed) ? Math.max(0.1, speed) : 1;
    await handle.page.waitForTimeout(Math.max(0, Math.round(duration / speedMultiplier)));
  } finally {
    try {
      if (selected) await handle.page.evaluate(() => window.getSelection()?.removeAllRanges());
    } finally {
      await range.dispose();
    }
  }
}
