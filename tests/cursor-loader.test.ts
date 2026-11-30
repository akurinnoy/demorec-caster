import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserManager } from '../src/browser.js';

describe('VirtualCursor loader motion', () => {
  let manager: BrowserManager;
  let nextTab = 0;

  beforeAll(async () => {
    manager = new BrowserManager();
    await manager.launch({ width: 800, height: 600, headless: true });
  });

  afterAll(async () => {
    await manager.close();
  });

  it('orbits from the drawn cursor and restores its styles without mouse events', async () => {
    const { page, cursor } = await manager.openTab(
      `loader-circle-${nextTab++}`,
      'data:text/html,<html><body></body></html>'
    );
    const original = await page.evaluate(() => {
      const overlay = window.__demorec_cursor!;
      overlay.style.transform = 'translate(180px, 170px) rotate(17deg)';
      overlay.style.opacity = '0.65';
      overlay.style.transformOrigin = '25% 75%';
      overlay.style.transition = 'opacity 0.3s linear';
      (window as any).loaderInputEvents = 0;
      for (const name of ['mousemove', 'mousedown', 'mouseup', 'pointermove', 'pointerdown', 'click']) {
        window.addEventListener(name, () => (window as any).loaderInputEvents++, true);
      }
      return {
        transform: overlay.style.transform,
        opacity: overlay.style.opacity,
        transformOrigin: overlay.style.transformOrigin,
        transition: overlay.style.transition
      };
    });

    const animation = cursor.loader('circle', 280);
    const transforms: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(28);
      transforms.push(await page.evaluate(() => window.__demorec_cursor!.style.transform));
    }
    await animation;

    const result = await page.evaluate(() => ({
      transform: window.__demorec_cursor!.style.transform,
      opacity: window.__demorec_cursor!.style.opacity,
      transformOrigin: window.__demorec_cursor!.style.transformOrigin,
      transition: window.__demorec_cursor!.style.transition,
      trailCount: document.querySelectorAll('#__demorec_loader_trail').length,
      inputEvents: (window as any).loaderInputEvents
    }));
    const angles = transforms.map((transform) => transform.match(/rotate\(([-\d.]+)deg\)/)?.[1]);

    expect(new Set(transforms).size).toBeGreaterThan(1);
    expect(new Set(angles.filter(Boolean)).size).toBeGreaterThan(1);
    expect(result).toEqual({ ...original, trailCount: 0, inputEvents: 0 });
  });

  it('cleans up an active loader before starting another one', async () => {
    const { page, cursor } = await manager.openTab(
      `loader-overlap-${nextTab++}`,
      'data:text/html,<html><body></body></html>'
    );
    await cursor.setPosition(360, 260, 0.7);
    const original = await page.evaluate(() => ({
      transform: window.__demorec_cursor!.style.transform,
      opacity: window.__demorec_cursor!.style.opacity
    }));

    const started = Date.now();
    const first = cursor.loader('infinity', 600);
    await page.waitForTimeout(40);
    const second = cursor.loader('circle', 80);
    await Promise.all([first, second]);
    const elapsed = Date.now() - started;
    const result = await page.evaluate(() => ({
      transform: window.__demorec_cursor!.style.transform,
      opacity: window.__demorec_cursor!.style.opacity,
      trailCount: document.querySelectorAll('#__demorec_loader_trail').length
    }));

    expect(elapsed).toBeLessThan(450);
    expect(result).toEqual({ ...original, trailCount: 0 });
  });

  it('keeps both loops moving inward from the top edge and restores the drawn position', async () => {
    const { page, cursor } = await manager.openTab(
      `loader-top-edge-${nextTab++}`,
      'data:text/html,<html><body></body></html>'
    );
    await cursor.setPosition(360, 0, 0.4);
    const original = await page.evaluate(() => window.__demorec_cursor!.style.transform);

    const circle = cursor.loader('circle', 180);
    await page.waitForTimeout(45);
    const circleDuring = await page.evaluate(() => window.__demorec_cursor!.style.transform);
    await circle;
    const circlePosition = circleDuring.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);

    const infinity = cursor.loader('infinity', 240);
    await page.waitForTimeout(70);
    const infinityDuring = await page.evaluate(() => window.__demorec_cursor!.style.transform);
    await infinity;
    const infinityPosition = infinityDuring.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);

    expect(Number(circlePosition?.[1])).toBeGreaterThan(360);
    expect(Number(infinityPosition?.[2])).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.__demorec_cursor!.style.transform)).toBe(original);
    expect(await page.evaluate(() => window.__demorec_cursor!.style.opacity)).toBe('0.4');
  });

  it('draws a horizontal fading infinity trail and completes when animation frames are paused', async () => {
    const { page, cursor } = await manager.openTab(
      `loader-infinity-${nextTab++}`,
      'data:text/html,<html><body></body></html>'
    );
    await cursor.setPosition(360, 260, 0.7);
    await page.evaluate(() => {
      const w = window as any;
      w.requestAnimationFrame = () => 0;
      w.loaderSamples = [];
      w.loaderSampler = setInterval(() => {
        const transform = window.__demorec_cursor!.style.transform;
        const position = transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);
        if (position) {
          const lines = Array.from(document.querySelectorAll('#__demorec_loader_trail line'));
          w.loaderSamples.push({
            x: Number(position[1]),
            y: Number(position[2]),
            trailCount: lines.filter((line) => Number(line.getAttribute('opacity')) > 0).length,
            trailOpacities: lines.map((line) => Number(line.getAttribute('opacity')))
          });
        }
      }, 10);
    });

    const outcome = await Promise.race([
      cursor.loader('infinity', 480).then(() => 'finished'),
      page.waitForTimeout(1500).then(() => 'timed out')
    ]);
    const result = await page.evaluate(() => {
      const w = window as any;
      clearInterval(w.loaderSampler);
      return {
        samples: w.loaderSamples as Array<{
          x: number;
          y: number;
          trailCount: number;
          trailOpacities: number[];
        }>,
        overlayTransform: window.__demorec_cursor!.style.transform,
        trailsAfter: document.querySelectorAll('#__demorec_loader_trail').length
      };
    });
    const xs = result.samples.map((sample) => sample.x);
    const ys = result.samples.map((sample) => sample.y);
    const xSpan = Math.max(...xs) - Math.min(...xs);
    const ySpan = Math.max(...ys) - Math.min(...ys);
    const maxTrailCount = Math.max(...result.samples.map((sample) => sample.trailCount));
    const hasFadingTrail = result.samples.some((sample) => {
      const visible = sample.trailOpacities.filter((opacity) => opacity > 0);
      return visible.length > 2 && Math.max(...visible) - Math.min(...visible) > 0.05;
    });

    expect(outcome).toBe('finished');
    expect(maxTrailCount).toBeGreaterThan(20);
    expect(maxTrailCount).toBeLessThanOrEqual(24);
    expect(hasFadingTrail).toBe(true);
    expect(xSpan).toBeGreaterThan(ySpan * 1.5);
    expect(result.trailsAfter).toBe(0);
    expect(result.overlayTransform).toBe('translate(358.244px, 259px)');
  });
});
