import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserManager } from '../src/browser.js';
import { highlight } from '../src/highlight.js';

const dataUrl = (html: string): string => `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;

describe('highlight action', () => {
  let manager: BrowserManager;

  beforeAll(async () => {
    manager = new BrowserManager();
    await manager.launch({ width: 900, height: 600, headless: true });
  });

  afterAll(async () => {
    await manager.close();
  });

  it('waits for a late target, scrolls it into view, and glides the cursor there', async () => {
    const html = `
      <html><body style="height: 1800px">
        <script>
          setTimeout(() => {
            const toast = document.createElement('div');
            toast.id = 'late-toast';
            toast.textContent = 'Saved';
            Object.assign(toast.style, { position: 'absolute', left: '80px', top: '1300px', width: '180px', height: '50px' });
            document.body.append(toast);
          }, 75);
        </script>
      </body></html>`;
    const handle = await manager.openTab('late-target', dataUrl(html));

    await highlight(handle, { selector: '#late-toast', shape: 'outline', duration: 100 }, 5);

    const box = await handle.page.locator('#late-toast').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(600);
    expect(await handle.page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(handle.cursor.getLocation().x).toBeCloseTo(box!.x + box!.width / 2, 0);
    expect(handle.cursor.getLocation().y).toBeCloseTo(box!.y + box!.height / 2, 0);
  });

  it.each(['outline', 'ring'] as const)('traces a fading $shape path around live target geometry without input', async (shape) => {
    const handle = await manager.openTab(`shape-${shape}`, dataUrl(`
      <html><body>
        <button id="target" style="position:fixed;left:120px;top:${shape === 'ring' ? 520 : 140}px;width:160px;height:52px">
          <span>Activate</span>
        </button>
        <script>window.clickCount = 0; document.querySelector('#target').addEventListener('click', () => window.clickCount++);</script>
      </body></html>`));

    await handle.cursor.setPosition(30, 30);
    await handle.page.evaluate(() => {
      const page = window as any;
      page.__highlightInputEvents = 0;
      for (const type of ['mousemove', 'mousedown', 'mouseup', 'click']) {
        window.addEventListener(type, () => page.__highlightInputEvents++, { capture: true });
      }
    });

    const originalTransform = await handle.page.evaluate(() => window.__demorec_cursor!.style.transform);
    const run = highlight(handle, { selector: '#target', shape, duration: 900 }, 1);
    const overlay = handle.page.locator('#__demorec_highlight');
    await overlay.waitFor({ state: 'visible' });
    const approach = await handle.page.evaluate(() => {
      const highlight = document.querySelector('#__demorec_highlight');
      return {
        phase: highlight?.getAttribute('data-phase'),
        trail: highlight?.querySelector('[data-trail]')?.getAttribute('d') ?? null
      };
    });
    expect(approach.phase).toBe('approach');
    expect(approach.trail).toBeNull();
    await handle.page.waitForFunction(() => {
      const highlight = document.querySelector('#__demorec_highlight');
      return highlight?.getAttribute('data-phase') === 'trace' && Boolean(highlight.querySelector('[data-trail]')?.getAttribute('d'));
    });

    const first = await handle.page.evaluate(() => {
      const target = document.querySelector('#target')!.getBoundingClientRect();
      const highlight = document.querySelector('#__demorec_highlight')!;
      const guide = highlight.querySelector('[data-guide]') as SVGPathElement | null;
      const trail = highlight.querySelector('[data-trail]') as SVGPathElement | null;
      const cursorPath = document.querySelector('#__demorec_cursor svg path') as SVGPathElement;
      const tip = new DOMPoint(18.139, 0).matrixTransform(cursorPath.getScreenCTM()!);
      const trailEnd = trail?.getAttribute('d') ? trail.getPointAtLength(trail.getTotalLength()) : null;
      const segments = [...highlight.querySelectorAll('[data-trail-segment]')];
      const guideBounds = guide?.getBBox();
      return {
        target: { x: target.x, y: target.y, width: target.width, height: target.height },
        shape: highlight.getAttribute('data-shape'),
        hasGuide: guide !== null,
        guideBounds: guideBounds ? { x: guideBounds.x, y: guideBounds.y, width: guideBounds.width, height: guideBounds.height } : null,
        trail: trail?.getAttribute('d') ?? '',
        trailStroke: trail ? getComputedStyle(trail).stroke : 'none',
        trailOpacity: trail ? Number(getComputedStyle(trail).opacity) : 0,
        tipGap: trailEnd ? Math.hypot(tip.x - trailEnd.x, tip.y - trailEnd.y) : null,
        visibleSegments: segments.filter((segment) => Number(getComputedStyle(segment).opacity) > 0).length,
        pointerEvents: getComputedStyle(highlight).pointerEvents,
        cursorTransform: window.__demorec_cursor!.style.transform,
        inputEvents: (window as any).__highlightInputEvents
      };
    });
    expect(first.shape).toBe(shape);
    expect(first.guideBounds.x).toBeLessThan(first.target.x);
    expect(first.guideBounds.y).toBeLessThan(first.target.y);
    expect(first.guideBounds.x + first.guideBounds.width).toBeGreaterThan(first.target.x + first.target.width);
    expect(first.guideBounds.y + first.guideBounds.height).toBeGreaterThan(first.target.y + first.target.height);
    expect(first.trail).toMatch(/^M .+ L /);
    expect(first.trailStroke).not.toBe('none');
    expect(first.trailOpacity).toBeGreaterThan(0);
    expect(first.tipGap).toBeLessThan(0.1);
    expect(first.visibleSegments).toBeGreaterThan(0);
    expect(first.pointerEvents).toBe('none');
    expect(first.cursorTransform).not.toBe(originalTransform);
    expect(first.inputEvents).toBe(0);

    await handle.page.locator('#target').evaluate((element, top) => {
      const target = element as HTMLElement;
      target.style.left = '260px';
      target.style.top = `${top}px`;
    }, shape === 'ring' ? 540 : 180);
    await handle.page.waitForTimeout(60);
    const moved = await handle.page.evaluate(() => {
      const target = document.querySelector('#target')!.getBoundingClientRect();
      const guide = document.querySelector('#__demorec_highlight [data-guide]') as SVGPathElement | null;
      const bounds = guide?.getBBox();
      return { target: { x: target.x, y: target.y, width: target.width, height: target.height }, guide: bounds ? { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height } : null };
    });
    expect(moved.guide).not.toBeNull();
    expect(moved.guide!.x).toBeGreaterThan(first.guideBounds!.x + 100);
    expect(moved.guide!.y).toBeGreaterThan(first.guideBounds!.y + 20);

    await handle.page.mouse.click(moved.target.x + moved.target.width / 2, moved.target.y + moved.target.height / 2);
    expect(await handle.page.evaluate(() => (window as unknown as { clickCount: number }).clickCount)).toBe(1);
    await run;
    expect(await overlay.count()).toBe(0);
    expect(handle.cursor.getLocation().x).toBeCloseTo(moved.target.x + moved.target.width / 2, 0);
    expect(handle.cursor.getLocation().y).toBeCloseTo(moved.target.y + moved.target.height / 2, 0);
  });

  it('wraps selector failures with a useful target message', async () => {
    const handle = await manager.openTab('bad-selector', dataUrl('<html><body></body></html>'));

    await expect(highlight(handle, { selector: '[', shape: 'outline', duration: 100 }, 1))
      .rejects.toThrow(/Unable to highlight "\["/);
  });

  it('rejects ambiguous selectors with a useful target message', async () => {
    const handle = await manager.openTab('ambiguous-selector', dataUrl('<html><body><button>First</button><button>Second</button></body></html>'));

    await expect(highlight(handle, { selector: 'button', shape: 'outline', duration: 20 }, 10))
      .rejects.toThrow(/Unable to highlight "button".*strict mode violation/i);
  });

  it('finishes the hold when animation frames stop firing', async () => {
    const handle = await manager.openTab('frozen-frames', dataUrl('<html><body><button id="target" style="position:fixed;left:100px;top:100px;width:40px;height:20px">Target</button></body></html>'));
    await handle.cursor.setPosition(120, 110);
    await handle.page.evaluate(() => {
      const page = window as any;
      page.__realRequestAnimationFrame = window.requestAnimationFrame.bind(window);
      page.__pendingRequestAnimationFrame = undefined;
      window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
        page.__pendingRequestAnimationFrame = callback;
        return 1;
      }) as typeof window.requestAnimationFrame;
    });

    let completed = false;
    const task = highlight(handle, { selector: '#target', shape: 'outline', duration: 100 }, 1).then(() => {
      completed = true;
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(completed).toBe(true);
    } finally {
      await handle.page.evaluate(() => {
        const page = window as any;
        window.requestAnimationFrame = page.__realRequestAnimationFrame;
        page.__pendingRequestAnimationFrame?.(performance.now());
      });
      await task;
    }
    expect(await handle.page.locator('#__demorec_highlight').count()).toBe(0);
  });
});
