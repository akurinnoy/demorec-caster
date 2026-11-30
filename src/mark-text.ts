import type { TabHandle } from './browser.js';
import { CURSOR_HOTSPOT } from './cursor.js';
import { resolveTextRange } from './text-range.js';

export async function markText(
  handle: TabHandle,
  options: { selector: string; text?: string; duration: number },
  speed: number
): Promise<void> {
  const { selector, text, duration } = options;
  if (!selector.trim()) throw new Error('Selector must not be empty.');
  if (!Number.isFinite(duration) || duration < 0) {
    throw new Error('Mark duration must be a nonnegative number.');
  }
  if (text === '') throw new Error('Text to mark must not be empty.');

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
  try {
    const lines = await range.evaluate((selectionRange) => {
      const root = selectionRange.commonAncestorContainer;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = root.nodeType === Node.TEXT_NODE ? [root as Text] : [];
      while (walker.nextNode()) nodes.push(walker.currentNode as Text);

      const fragments: Array<{ left: number; right: number; top: number; bottom: number }> = [];
      for (const node of nodes) {
        if (!selectionRange.intersectsNode(node)) continue;
        const nodeRange = document.createRange();
        nodeRange.selectNodeContents(node);

        const start = node === selectionRange.startContainer ? selectionRange.startOffset : 0;
        const end = node === selectionRange.endContainer ? selectionRange.endOffset : node.length;
        if (end <= start || !node.parentElement) continue;
        const visibility = getComputedStyle(node.parentElement).visibility;
        if (visibility === 'hidden' || visibility === 'collapse') continue;

        nodeRange.setStart(node, start);
        nodeRange.setEnd(node, end);
        for (const rect of Array.from(nodeRange.getClientRects())) {
          const left = Math.max(0, rect.left);
          const right = Math.min(window.innerWidth, rect.right);
          const top = Math.max(0, rect.top);
          const bottom = Math.min(window.innerHeight, rect.bottom);
          if (right > left && bottom > top) {
            fragments.push({ left, right, top, bottom });
          }
        }
      }

      fragments.sort((a, b) => a.top - b.top || a.left - b.left);
      const rows: Array<{ top: number; bottom: number; centerY: number; fragments: typeof fragments }> = [];
      for (const fragment of fragments) {
        const row = rows.find((candidate) => {
          const overlap = Math.min(candidate.bottom, fragment.bottom) - Math.max(candidate.top, fragment.top);
          return overlap >= Math.min(candidate.bottom - candidate.top, fragment.bottom - fragment.top) * 0.5;
        });
        if (row) {
          row.top = Math.min(row.top, fragment.top);
          row.bottom = Math.max(row.bottom, fragment.bottom);
          row.fragments.push(fragment);
        } else {
          rows.push({ top: fragment.top, bottom: fragment.bottom, centerY: (fragment.top + fragment.bottom) / 2, fragments: [fragment] });
        }
      }

      return rows.map((row) => {
        const merged: typeof fragments = [];
        for (const fragment of row.fragments.sort((a, b) => a.left - b.left)) {
          const previous = merged[merged.length - 1];
          if (previous && fragment.left - previous.right <= 2) {
            previous.left = Math.min(previous.left, fragment.left);
            previous.right = Math.max(previous.right, fragment.right);
            previous.top = Math.min(previous.top, fragment.top);
            previous.bottom = Math.max(previous.bottom, fragment.bottom);
          } else {
            merged.push({ ...fragment });
          }
        }
        return {
          left: Math.min(...merged.map((fragment) => fragment.left)),
          right: Math.max(...merged.map((fragment) => fragment.right)),
          top: Math.min(...merged.map((fragment) => fragment.top)),
          bottom: Math.max(...merged.map((fragment) => fragment.bottom)),
          centerY: row.centerY,
          cursorStartX: Math.max(2, Math.min(window.innerWidth - 2, Math.min(...merged.map((fragment) => fragment.left)))),
          cursorEndX: Math.max(2, Math.min(window.innerWidth - 2, Math.max(...merged.map((fragment) => fragment.right)))),
          cursorY: Math.max(2, Math.min(window.innerHeight - 2, row.centerY)),
          fragments: merged
        };
      });
    });

    if (lines.length === 0) throw new Error(`Selector "${selector}" contains no visible text range to mark.`);
    await handle.cursor.glideTo(lines[0].cursorStartX, lines[0].cursorY, speed);

    const speedMultiplier = Number.isFinite(speed) ? Math.max(0.1, speed) : 1;
    const totalDuration = Math.max(20, Math.round(duration / speedMultiplier));
    const sweepDuration = totalDuration * Math.min(0.37, 0.13 + 0.06 * (lines.length - 1));
    const fadeDuration = totalDuration * 0.18;
    const holdDuration = totalDuration - sweepDuration - fadeDuration;
    const end = await handle.page.evaluate(async ({ lines, sweepDuration, holdDuration, fadeDuration, hotspot }) => {
      const container = document.createElement('div');
      container.id = '__demorec_marker';
      container.dataset.demorecMarker = '';
      Object.assign(container.style, {
        position: 'fixed',
        inset: '0',
        pointerEvents: 'none',
        zIndex: '2147483646'
      });
      const markerAnimations: Animation[] = [];
      let cursorAnimation: Animation | undefined;
      let fadeAnimation: Animation | undefined;
      const overlays: HTMLDivElement[] = [];
      try {
        for (const line of lines) {
          const overlay = document.createElement('div');
          overlay.dataset.demorecMarkerLine = '';
          Object.assign(overlay.style, {
            position: 'fixed',
            left: `${line.left}px`,
            top: `${line.top}px`,
            width: `${line.right - line.left}px`,
            height: `${line.bottom - line.top}px`,
            clipPath: 'inset(0 100% 0 0)'
          });
          for (const fragment of line.fragments) {
            const mark = document.createElement('span');
            Object.assign(mark.style, {
              position: 'absolute',
              left: `${fragment.left - line.left}px`,
              top: `${fragment.top - line.top}px`,
              width: `${fragment.right - fragment.left}px`,
              height: `${fragment.bottom - fragment.top}px`,
              background: 'rgba(255, 221, 0, 0.38)'
            });
            overlay.appendChild(mark);
          }
          container.appendChild(overlay);
          overlays.push(overlay);
        }
        document.documentElement.appendChild(container);

        const cursor = document.getElementById('__demorec_cursor');
        if (!cursor) throw new Error('The virtual cursor is unavailable.');

        const jumpBudget = lines.length > 1 ? sweepDuration * 0.2 : 0;
        const lineDuration = (sweepDuration - jumpBudget) / lines.length;
        const jumpDuration = lines.length > 1 ? jumpBudget / (lines.length - 1) : 0;
        for (const [index, overlay] of overlays.entries()) {
          markerAnimations.push(overlay.animate(
            [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
            { duration: lineDuration, delay: index * (lineDuration + jumpDuration), easing: 'linear', fill: 'forwards' }
          ));
        }

        const cursorFrames: Keyframe[] = [{
          transform: `translate(${lines[0].cursorStartX - hotspot.x}px, ${lines[0].cursorY - hotspot.y}px)`,
          offset: 0
        }];
        let elapsed = 0;
        for (let index = 0; index < lines.length; index++) {
          const line = lines[index];
          elapsed += lineDuration;
          cursorFrames.push({
            transform: `translate(${line.cursorEndX - hotspot.x}px, ${line.cursorY - hotspot.y}px)`,
            offset: index === lines.length - 1 ? 1 : Math.min(1, elapsed / sweepDuration)
          });
          if (index + 1 < lines.length) {
            elapsed += jumpDuration;
            cursorFrames.push({
              transform: `translate(${lines[index + 1].cursorStartX - hotspot.x}px, ${lines[index + 1].cursorY - hotspot.y}px)`,
              offset: Math.min(1, elapsed / sweepDuration)
            });
          }
        }

        cursorAnimation = cursor.animate(cursorFrames, { duration: sweepDuration, easing: 'linear', fill: 'forwards' });
        await Promise.all([...markerAnimations.map((animation) => animation.finished), cursorAnimation.finished]);
        fadeAnimation = container.animate(
          [{ opacity: 1, offset: 0 }, { opacity: 1, offset: holdDuration / (holdDuration + fadeDuration) }, { opacity: 0, offset: 1 }],
          { duration: holdDuration + fadeDuration, fill: 'forwards' }
        );
        await fadeAnimation.finished;
        const last = lines[lines.length - 1];
        const endPoint = { x: last.cursorEndX, y: last.cursorY };
        cursor.style.transform = `translate(${endPoint.x - hotspot.x}px, ${endPoint.y - hotspot.y}px)`;
        return endPoint;
      } finally {
        cursorAnimation?.cancel();
        fadeAnimation?.cancel();
        for (const animation of markerAnimations) animation.cancel();
        container.remove();
      }
    }, { lines, sweepDuration, holdDuration, fadeDuration, hotspot: CURSOR_HOTSPOT });

    await handle.cursor.setPosition(end.x, end.y);
  } finally {
    try {
      await handle.page.evaluate(() => document.getElementById('__demorec_marker')?.remove());
    } catch {}
    await range.dispose();
  }
}
