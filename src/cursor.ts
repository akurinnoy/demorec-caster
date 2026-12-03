import type { Page, Locator } from 'playwright';
import { path } from 'ghost-cursor';

export const CURSOR_HOTSPOT = { x: 1.756, y: 1 } as const;
export const CURSOR_NOSE_ANGLE_OFFSET = 109;

declare global {
  interface Window {
    __demorec_initialized?: boolean;
    __demorec_cursor?: HTMLDivElement;
    __demorec_setCursor?: (x: number, y: number, opacity?: number) => void;
    __demorec_ripple?: (x: number, y: number, width?: number) => void;
    __demorec_loaderCleanup?: () => void;
    __demorec_scrollCue?: (show: boolean) => void;
  }
}

/**
 * Script injected into every page via page.addInitScript()
 * Renders an SVG cursor overlay and CSS click ripples.
 */
export const CURSOR_INIT_SCRIPT = `
(() => {
  if (window.__demorec_initialized) return;
  window.__demorec_initialized = true;

  let currentX = 100;
  let currentY = 100;
  let currentOpacity = 1;
  let scrollCueTimer;
  let scrollCueListener;

  const hideScrollCue = () => {
    if (scrollCueListener) {
      window.removeEventListener('scroll', scrollCueListener);
      scrollCueListener = undefined;
    }
    if (scrollCueTimer !== undefined) {
      window.clearTimeout(scrollCueTimer);
      scrollCueTimer = undefined;
    }
    document.getElementById('__demorec_scroll_cue')?.remove();
  };

  window.__demorec_scrollCue = (show) => {
    hideScrollCue();
    if (!show || !window.__demorec_cursor) return;

    const cue = document.createElement('div');
    cue.id = '__demorec_scroll_cue';
    cue.innerHTML = '<svg width="16" height="32" viewBox="0 0 16 32" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M3 11 L8 6 L13 11 M3 21 L8 26 L13 21" fill="none" stroke="#111111" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M3 11 L8 6 L13 11 M3 21 L8 26 L13 21" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
    Object.assign(cue.style, {
      position: 'absolute',
      left: '28px',
      top: '-8px',
      pointerEvents: 'none',
      animation: 'demorec-scroll-cue 1s ease-in-out infinite'
    });
    window.__demorec_cursor.appendChild(cue);

    scrollCueListener = () => {
      if (scrollCueTimer !== undefined) window.clearTimeout(scrollCueTimer);
      scrollCueTimer = window.setTimeout(hideScrollCue, 120);
    };
    window.addEventListener('scroll', scrollCueListener, { passive: true });
  };

  window.__demorec_setCursor = (x, y, opacity = 1) => {
    currentX = x;
    currentY = y;
    currentOpacity = opacity;
    if (window.__demorec_cursor) {
      window.__demorec_cursor.style.transform = 'translate(' + (x - ${CURSOR_HOTSPOT.x}) + 'px, ' + (y - ${CURSOR_HOTSPOT.y}) + 'px)';
      window.__demorec_cursor.style.opacity = '' + opacity;
    }
  };

  window.__demorec_ripple = (x, y, width = 30) => {
    const target = document.body || document.documentElement;
    if (!target) return;
    const height = Math.min(width, 48);
    const ripple = document.createElement('div');
    Object.assign(ripple.style, {
      position: 'fixed',
      left: (x - width / 2) + 'px',
      top: (y - height / 2) + 'px',
      width: width + 'px',
      height: height + 'px',
      borderRadius: '50%',
      background: 'rgba(30, 144, 255, 0.45)',
      boxShadow: '0 0 10px rgba(30, 144, 255, 0.6)',
      pointerEvents: 'none',
      zIndex: '2147483646',
      animation: 'demorec-ripple 0.5s ease-out forwards'
    });
    target.appendChild(ripple);
    setTimeout(() => ripple.remove(), 550);
  };

  const mount = () => {
    const target = document.body || document.documentElement;
    if (!target || document.getElementById('__demorec_cursor')) return;

    // Add styles for cursor, ripples, and suppression of OS cursor
    if (!document.getElementById('__demorec_styles')) {
      const style = document.createElement('style');
      style.id = '__demorec_styles';
      style.textContent = \`
        * {
          cursor: none !important;
        }
        @keyframes demorec-ripple {
          0% {
            transform: scale(0.2);
            opacity: 0.9;
          }
          100% {
            transform: scale(2.4);
            opacity: 0;
          }
        }
        @keyframes demorec-scroll-cue {
          0%, 100% { opacity: .55 }
          50% { opacity: 1 }
        }
      \`;
      (document.head || target).appendChild(style);
    }

    // Create SVG Cursor DOM Element
    const cursor = document.createElement('div');
    cursor.id = '__demorec_cursor';
    cursor.innerHTML = \`
      <svg width="24" height="24" viewBox="-24 -24 576 576" xmlns="http://www.w3.org/2000/svg">
        <!-- Font Awesome Free 5.15.4 by @fontawesome; Copyright Fonticons, Inc.
             Source: https://github.com/FortAwesome/Font-Awesome/blob/5.15.4/svgs/solid/mouse-pointer.svg
             License: CC BY 4.0, https://creativecommons.org/licenses/by/4.0/; https://fontawesome.com/license/free
             Adapted by scaling the unmodified path into a padded 24px viewBox with black fill and a white 2.3px keyline (stroke-width 56); its nose maps to hotspot (1.756px, 1px). -->
        <path d="M302.189 329.126H196.105l55.831 135.993c3.889 9.428-.555 19.999-9.444 23.999l-49.165 21.427c-9.165 4-19.443-.571-23.332-9.714l-53.053-129.136-86.664 89.138C18.729 472.71 0 463.554 0 447.977V18.299C0 1.899 19.921-6.096 30.277 5.443l284.412 292.542c11.472 11.179 3.007 31.141-12.5 31.141z"
              fill="#111111" stroke="#FFFFFF" stroke-width="56" stroke-linejoin="round"/>
      </svg>
    \`;
    Object.assign(cursor.style, {
      position: 'fixed',
      top: '0px',
      left: '0px',
      pointerEvents: 'none',
      zIndex: '2147483647',
      transform: 'translate(' + (currentX - ${CURSOR_HOTSPOT.x}) + 'px, ' + (currentY - ${CURSOR_HOTSPOT.y}) + 'px)',
      opacity: '' + currentOpacity,
      filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.9))',
      transition: 'opacity 0.15s ease'
    });
    target.appendChild(cursor);
    window.__demorec_cursor = cursor;
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }

  // Synchronize cursor position on mousemove events emitted by Playwright
  window.addEventListener('mousemove', (e) => {
    window.__demorec_setCursor(e.clientX, e.clientY);
  }, { passive: true });

  // Trigger visual ripple on mousedown
  window.addEventListener('mousedown', (e) => {
    window.__demorec_ripple(e.clientX, e.clientY);
  }, { passive: true });
})();
`;

export interface CursorPosition {
  x: number;
  y: number;
}

export class VirtualCursor {
  private location: CursorPosition;

  constructor(public page: Page, initialPos: CursorPosition = { x: 100, y: 100 }) {
    this.location = { ...initialPos };
  }

  /**
   * Directly sets the position and opacity of the virtual cursor in the DOM.
   */
  async setPosition(x: number, y: number, opacity = 1): Promise<void> {
    this.location = { x, y };
    await this.page.evaluate(
      ([xVal, yVal, opVal]) => {
        window.__demorec_setCursor?.(xVal, yVal, opVal);
      },
      [x, y, opacity]
    );
  }

  async scrollCue(show: boolean): Promise<void> {
    await this.page.evaluate((visible) => window.__demorec_scrollCue?.(visible), show);
  }

  /** Animates one closed cursor-overlay loop without moving Playwright's mouse. */
  async loader(pattern: 'circle' | 'infinity', durationMs: number, speedMultiplier = 1): Promise<void> {
    if (!Number.isFinite(durationMs) || durationMs < 0 || !Number.isFinite(speedMultiplier)) {
      throw new Error('Loader duration and speed must be finite numbers.');
    }

    const scaledDuration = durationMs / Math.max(0.1, speedMultiplier);
    if (!Number.isFinite(scaledDuration)) {
      throw new Error('Loader duration and speed produce an invalid duration.');
    }

    const duration = Math.max(1, Math.round(scaledDuration));
    const animation = this.page.evaluate(async ({ pattern, duration, noseAngleOffset }) => {
      window.__demorec_loaderCleanup?.();
      const cursor = window.__demorec_cursor;
      if (!cursor) return;

      const originalTransform = cursor.style.transform;
      const originalTransformOrigin = cursor.style.transformOrigin;
      const translate = originalTransform.match(/translate\(\s*([-+\d.e]+)px,\s*([-+\d.e]+)px\)/);
      if (!translate) return;

      const startX = Number(translate[1]);
      const startY = Number(translate[2]);
      const startCenterX = startX + 12;
      const startCenterY = startY + 12;
      const width = window.innerWidth;
      const height = window.innerHeight;
      const inset = Math.max(
        0,
        Math.min(Math.SQRT2 * 12, startCenterX, width - startCenterX, startCenterY, height - startCenterY)
      );
      const trailPoints: Array<{ x: number; y: number }> = [];
      const trailLines: SVGLineElement[] = [];
      let trail: SVGSVGElement | undefined;
      let timer: number | undefined;
      let trailTimer: number | undefined;
      let started = 0;
      let resolveComplete: (() => void) | undefined;
      const complete = new Promise<void>((resolve) => {
        resolveComplete = resolve;
      });

      const circle = { angle: 0, radius: 0 };
      for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        let radius = 36;
        for (const [space, divisor] of [
          [startCenterX - inset, 1 + cos],
          [width - inset - startCenterX, 1 - cos],
          [startCenterY - inset, 1 + sin],
          [height - inset - startCenterY, 1 - sin]
        ]) {
          if (divisor > 0.000001) radius = Math.min(radius, space / divisor);
          else if (space < 0) radius = 0;
        }
        radius = Math.max(0, radius);
        if (radius > circle.radius) Object.assign(circle, { angle, radius });
      }
      const leftSpace = startCenterX - inset;
      const rightSpace = width - inset - startCenterX;
      const topSpace = startCenterY - inset;
      const bottomSpace = height - inset - startCenterY;
      let infinityPhase = 0;
      let infinityCenterY = startCenterY;
      let infinityY = Math.min(15, topSpace, bottomSpace);
      if (topSpace < 15 && topSpace < bottomSpace) {
        infinityY = Math.min(15, bottomSpace / 2);
        infinityCenterY += infinityY;
        infinityPhase = rightSpace >= leftSpace ? -Math.PI / 4 : (3 * Math.PI) / 4;
      } else if (bottomSpace < 15 && bottomSpace < topSpace) {
        infinityY = Math.min(15, topSpace / 2);
        infinityCenterY -= infinityY;
        infinityPhase = rightSpace >= leftSpace ? (5 * Math.PI) / 4 : Math.PI / 4;
      }
      const phaseSin = Math.sin(infinityPhase);
      const infinityX = Math.max(
        0,
        Math.min(
          42,
          leftSpace / (1 + phaseSin),
          rightSpace / (1 - phaseSin)
        )
      );
      const infinityCenterX = startCenterX - infinityX * phaseSin;
      const sampleStep = Math.max(1, duration / 48);
      const state = {
        finished: false,
        cleanup() {
          if (state.finished) return;
          state.finished = true;
          if (timer !== undefined) window.clearTimeout(timer);
          if (trailTimer !== undefined) window.clearTimeout(trailTimer);
          trail?.remove();
          cursor.style.transform = originalTransform;
          cursor.style.transformOrigin = originalTransformOrigin;
          if (window.__demorec_loaderCleanup === state.cleanup) delete window.__demorec_loaderCleanup;
          resolveComplete?.();
        },
        positionAt(elapsed: number) {
          const angle = Math.min(1, elapsed / duration) * Math.PI * 2;
          if (pattern === 'circle') {
            const theta = circle.angle + angle;
            return {
              x: startCenterX - circle.radius * Math.cos(circle.angle) + circle.radius * Math.cos(theta),
              y: startCenterY - circle.radius * Math.sin(circle.angle) + circle.radius * Math.sin(theta),
              dx: -Math.sin(theta),
              dy: Math.cos(theta)
            };
          }
          const theta = infinityPhase + angle;
          return {
            x: infinityCenterX + infinityX * Math.sin(theta),
            y: infinityCenterY + infinityY * Math.sin(2 * theta),
            dx: infinityX * Math.cos(theta),
            dy: 2 * infinityY * Math.cos(2 * theta)
          };
        },
        drawTrail(elapsed: number) {
          if (!trail) return;
          const { x, y } = state.positionAt(elapsed);
          trailPoints.push({ x, y });
          if (trailPoints.length > trailLines.length + 1) trailPoints.shift();
          const visible = Math.min(trailPoints.length - 1, trailLines.length);
          const first = trailPoints.length - visible - 1;
          for (let i = 0; i < visible; i++) {
            const line = trailLines[trailLines.length - visible + i];
            const from = trailPoints[first + i];
            const to = trailPoints[first + i + 1];
            line.setAttribute('x1', '' + from.x);
            line.setAttribute('y1', '' + from.y);
            line.setAttribute('x2', '' + to.x);
            line.setAttribute('y2', '' + to.y);
            line.setAttribute('opacity', '' + ((0.2 * (i + 1)) / visible));
          }
        },
        sampleTrail() {
          if (state.finished) return;
          const elapsed = performance.now() - started;
          state.drawTrail(elapsed);
          if (elapsed < duration) {
            trailTimer = window.setTimeout(() => state.sampleTrail(), sampleStep);
          }
        },
        tick() {
          if (state.finished) return;
          const elapsed = performance.now() - started;
          const { x, y, dx, dy } = state.positionAt(elapsed);
          const noseAngle = (Math.atan2(dy, dx) * 180) / Math.PI + noseAngleOffset;
          cursor.style.transform = `translate(${x - 12}px, ${y - 12}px) rotate(${noseAngle}deg)`;
          if (elapsed >= duration) state.cleanup();
          else timer = window.setTimeout(() => state.tick(), Math.max(1, Math.min(16, duration - elapsed)));
        }
      };
      window.__demorec_loaderCleanup = state.cleanup;

      try {
        if (pattern === 'infinity') {
          const target = document.body || document.documentElement;
          trail = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          trail.id = '__demorec_loader_trail';
          Object.assign(trail.style, {
            position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh',
            pointerEvents: 'none', zIndex: '2147483646'
          });
          for (let i = 0; i < 24; i++) {
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('stroke', '#4f9de8');
            line.setAttribute('stroke-width', '2');
            line.setAttribute('stroke-linecap', 'round');
            line.setAttribute('opacity', '0');
            trail.appendChild(line);
            trailLines.push(line);
          }
          target.appendChild(trail);
        }

        cursor.style.transformOrigin = '12px 12px';
        started = performance.now();
        state.tick();
        if (pattern === 'infinity') state.sampleTrail();
        await complete;
      } finally {
        state.cleanup();
      }
    }, { pattern, duration, noseAngleOffset: CURSOR_NOSE_ANGLE_OFFSET });

    let watchdog: ReturnType<typeof setTimeout> | undefined;
    try {
      const completed = await Promise.race([
        animation.then(() => true),
        new Promise<boolean>((resolve) => {
          watchdog = setTimeout(() => resolve(false), Math.min(2_147_483_647, duration + 1000));
        })
      ]);
      if (!completed) {
        await this.page.evaluate(() => window.__demorec_loaderCleanup?.());
        await animation;
      }
    } finally {
      if (watchdog) clearTimeout(watchdog);
    }
  }

  /**
   * Glides the cursor to target coordinates using smooth Bézier curves.
   */
  async glideTo(targetX: number, targetY: number, speedMultiplier = 1): Promise<void> {
    if (targetX === this.location.x && targetY === this.location.y) {
      await this.page.mouse.move(targetX, targetY);
      return;
    }

    const points = path(this.location, { x: targetX, y: targetY });
    const stepDelay = Math.max(1, Math.round(8 / Math.max(0.1, speedMultiplier)));
    for (const pt of points) {
      await this.page.mouse.move(pt.x, pt.y);
      this.location = { x: pt.x, y: pt.y };
      // Micro-delay between curve steps for human movement cadence
      await this.page.waitForTimeout(stepDelay);
    }
    this.location = { x: targetX, y: targetY };
  }

  /**
   * Fades out the cursor overlay (used before tab transitions).
   */
  async fadeOut(durationMs = 150): Promise<void> {
    await this.page.evaluate(() => {
      if (window.__demorec_cursor) {
        window.__demorec_cursor.style.opacity = '0';
      }
    });
    await this.page.waitForTimeout(durationMs);
  }

  /**
   * Fades in the cursor overlay (used after tab transitions).
   */
  async fadeIn(durationMs = 150): Promise<void> {
    await this.page.evaluate(() => {
      if (window.__demorec_cursor) {
        window.__demorec_cursor.style.opacity = '1';
      }
    });
    await this.page.waitForTimeout(durationMs);
  }

  /**
   * Moves along a Bézier curve to the target selector and executes a click with ripple feedback.
   */
  async click(selector: string, speedMultiplier = 1): Promise<void> {
    const locator: Locator = this.page.locator(selector).first();
    await locator.waitFor({ state: 'visible', timeout: 10000 });
    const box = await locator.boundingBox();
    if (!box) {
      throw new Error(`Element "${selector}" has no visible bounding box.`);
    }

    const targetX = box.x + box.width / 2;
    const targetY = box.y + box.height / 2;

    await this.glideTo(targetX, targetY, speedMultiplier);
    await this.page.mouse.down();
    await this.page.waitForTimeout(Math.max(20, Math.round(60 / speedMultiplier)));
    await this.page.mouse.up();
    await this.page.waitForTimeout(Math.max(80, Math.round(250 / Math.max(0.1, speedMultiplier))));
  }

  /**
   * Shows a wide press ripple at the tab strip edge, like a click on a browser tab.
   */
  async tabPress(x: number, width: number, speedMultiplier = 1): Promise<void> {
    await this.page.evaluate(
      (args) => window.__demorec_ripple?.(args.x, 0, args.width),
      { x, width }
    );
    await this.page.waitForTimeout(Math.max(80, Math.round(300 / Math.max(0.1, speedMultiplier))));
  }

  /**
   * Moves along a Bézier curve to the selector (or current location) and hovers with subtle micro-jitter.
   */
  async hover(selector?: string, durationMs = 2000, speedMultiplier = 1): Promise<void> {
    const effectiveDuration = Math.max(20, Math.round(durationMs / Math.max(0.1, speedMultiplier)));

    if (selector) {
      const locator: Locator = this.page.locator(selector).first();
      await locator.waitFor({ state: 'visible', timeout: 10000 });
      const box = await locator.boundingBox();
      if (box) {
        await this.glideTo(box.x + box.width / 2, box.y + box.height / 2, speedMultiplier);
      }
    }

    // Subtle micro-jitter over duration
    const startTime = Date.now();
    while (Date.now() - startTime < effectiveDuration) {
      const remaining = effectiveDuration - (Date.now() - startTime);
      if (remaining <= 0) break;
      const jitterStep = Math.min(250, remaining);
      const jitterX = this.location.x + (Math.random() * 2 - 1);
      const jitterY = this.location.y + (Math.random() * 2 - 1);
      await this.page.mouse.move(jitterX, jitterY);
      await this.page.waitForTimeout(jitterStep);
    }
  }

  /**
   * Retrieves the current cursor coordinate.
   */
  getLocation(): CursorPosition {
    return { ...this.location };
  }
}
