import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BrowserManager } from '../src/browser.js';

describe('Browser & Virtual Cursor Engine', () => {
  let manager: BrowserManager;

  beforeAll(async () => {
    manager = new BrowserManager();
    await manager.launch({ width: 1280, height: 720, headless: true });
  });

  afterAll(async () => {
    await manager.close();
  });

  it('should inject virtual cursor DOM element and styles on page load', async () => {
    const testHtml = `data:text/html,<html><body><h1>Demo Test</h1><button id="btn">Click Me</button></body></html>`;
    const { page } = await manager.openTab('tab1', testHtml);

    const cursorExists = await page.evaluate(() => {
      const el = document.getElementById('__demorec_cursor');
      return el !== null && el.tagName.toLowerCase() === 'div';
    });
    expect(cursorExists).toBe(true);

    const stylesExist = await page.evaluate(() => {
      return document.getElementById('__demorec_styles') !== null;
    });
    expect(stylesExist).toBe(true);
  });

  it('maps the upstream mouse-pointer nose to the supplied cursor coordinates', async () => {
    const { page } = await manager.openTab('cursor-hotspot', 'data:text/html,<html><body></body></html>');
    const geometry = await page.evaluate(() => {
      const icon = document.querySelector('#__demorec_cursor svg')!;
      const path = icon.querySelector('path')!;
      const matrix = path.getScreenCTM()!;
      const nose = new DOMPoint(18.139, 0).matrixTransform(matrix);
      return {
        viewBox: icon.getAttribute('viewBox'),
        width: icon.getAttribute('width'),
        height: icon.getAttribute('height'),
        fill: path.getAttribute('fill'),
        stroke: path.getAttribute('stroke'),
        keylineWidth: Number(path.getAttribute('stroke-width')) * matrix.a,
        nose: { x: nose.x, y: nose.y }
      };
    });

    expect(geometry).toMatchObject({
      viewBox: '-24 -24 576 576',
      width: '24',
      height: '24',
      fill: '#111111',
      stroke: '#FFFFFF'
    });
    expect(geometry.keylineWidth).toBeCloseTo(56 * 24 / 576, 5);
    expect(geometry.nose.x).toBeCloseTo(100, 3);
    expect(geometry.nose.y).toBeCloseTo(100, 3);
  });

  it('should update cursor transform coordinates and trigger ripple on click', async () => {
    const testHtml = `
      data:text/html,
      <html>
        <body>
          <button id="target-btn" style="position: absolute; left: 200px; top: 150px; width: 100px; height: 40px;">
            Action
          </button>
          <script>
            window.wasClicked = false;
            document.getElementById('target-btn').addEventListener('click', () => {
              window.wasClicked = true;
            });
          </script>
        </body>
      </html>
    `;
    const { page, cursor } = await manager.openTab('tab2', testHtml);

    // Test direct position update
    await cursor.setPosition(150, 120);
    const transform = await page.evaluate(() => {
      return document.getElementById('__demorec_cursor')?.style.transform;
    });
    expect(transform).toBe('translate(148.244px, 119px)');

    // Test click on target element
    await cursor.click('#target-btn');
    const wasClicked = await page.evaluate(() => (window as any).wasClicked);
    expect(wasClicked).toBe(true);
  });

  it('should handle tab switching and update active tab state', async () => {
    expect(manager.activeTabId).toBe('tab2');
    await manager.switchTab('tab1');
    expect(manager.activeTabId).toBe('tab1');

    const active = manager.getActive();
    expect(active.page).toBe(manager.tabs.get('tab1')?.page);
  });

  it('should click a control when the virtual cursor is already at its center', async () => {
    const testHtml = `data:text/html,<html><body><button id="same-position">Click</button><script>window.clickCount = 0; document.getElementById('same-position').addEventListener('click', () => window.clickCount++);</script></body></html>`;
    const { page, cursor } = await manager.openTab('same-position-click', testHtml);
    const box = await page.locator('#same-position').boundingBox();
    expect(box).not.toBeNull();
    const x = box!.x + box!.width / 2;
    const y = box!.y + box!.height / 2;

    await cursor.setPosition(x, y);
    await cursor.click('#same-position');

    expect(await page.evaluate(() => (window as any).clickCount)).toBe(1);
  });

  it('should dwell over the target after clicking', async () => {
    const testHtml = `data:text/html,<html><body><button id="dwell">Click</button></body></html>`;
    const { page, cursor } = await manager.openTab('click-dwell', testHtml);
    const box = await page.locator('#dwell').boundingBox();
    expect(box).not.toBeNull();
    await cursor.setPosition(box!.x + box!.width / 2, box!.y + box!.height / 2);

    const started = Date.now();
    await cursor.click('#dwell');

    expect(Date.now() - started).toBeGreaterThanOrEqual(250);
  });

  it('should show and hide the scroll cue inside the cursor overlay', async () => {
    const { page, cursor } = await manager.openTab('scroll-cue', 'data:text/html,<html><body></body></html>');

    await cursor.scrollCue(true);
    expect(await page.locator('#__demorec_cursor #__demorec_scroll_cue').count()).toBe(1);

    await cursor.scrollCue(false);
    expect(await page.locator('#__demorec_scroll_cue').count()).toBe(0);
  });

  it('should hide the scroll cue 120ms after the last scroll event', async () => {
    const { page, cursor } = await manager.openTab('scroll-cue-debounce', 'data:text/html,<html><body></body></html>');
    await page.evaluate(() => {
      const content = document.createElement('div');
      content.style.height = '2000px';
      document.body.appendChild(content);
    });
    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true);

    await cursor.scrollCue(true);
    await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
    await page.waitForTimeout(50);
    expect(await page.locator('#__demorec_scroll_cue').count()).toBe(1);

    await page.waitForTimeout(120);
    expect(await page.locator('#__demorec_scroll_cue').count()).toBe(0);
  });
});
