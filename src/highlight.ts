import type { TabHandle } from './browser.js';
import { CURSOR_HOTSPOT, CURSOR_NOSE_ANGLE_OFFSET } from './cursor.js';

export async function highlight(
  handle: TabHandle,
  options: { selector: string; shape: 'outline' | 'ring'; duration: number },
  speed: number
): Promise<void> {
  const { selector, shape, duration } = options;
  const locator = handle.page.locator(selector);
  const scaledDuration = Math.max(20, Math.round(duration / Math.max(0.1, speed)));

  try {
    await locator.waitFor({ state: 'visible', timeout: 10_000 });
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (!box) throw new Error('the visible element has no bounding box.');

    const start = handle.cursor.getLocation();
    await locator.evaluate((target, animation) => {
      const cursor = document.getElementById('__demorec_cursor') as HTMLDivElement | null;
      if (!cursor) throw new Error('the virtual cursor is unavailable.');

      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement & {
        __cleanup?: () => { x: number; y: number; opacity: number };
      };
      svg.id = '__demorec_highlight';
      svg.setAttribute('data-shape', animation.shape);
      svg.setAttribute('data-phase', 'approach');
      svg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
      Object.assign(svg.style, {
        position: 'fixed',
        left: '0',
        top: '0',
        width: '100vw',
        height: '100vh',
        overflow: 'visible',
        pointerEvents: 'none',
        zIndex: '2147483646'
      });

      const guide = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      guide.setAttribute('data-guide', '');
      guide.setAttribute('fill', 'none');
      guide.setAttribute('stroke', 'none');
      guide.style.visibility = 'hidden';
      svg.appendChild(guide);

      const trail = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      trail.setAttribute('data-trail', '');
      trail.setAttribute('fill', 'none');
      trail.setAttribute('stroke', '#ffbf00');
      trail.setAttribute('stroke-width', '2');
      trail.setAttribute('stroke-linecap', 'round');
      trail.setAttribute('stroke-linejoin', 'round');
      trail.setAttribute('opacity', '0.18');
      svg.appendChild(trail);

      const segments: SVGLineElement[] = [];
      for (let index = 0; index < 20; index++) {
        const segment = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        segment.setAttribute('data-trail-segment', '');
        segment.setAttribute('stroke', '#ffbf00');
        segment.setAttribute('stroke-width', '2');
        segment.setAttribute('stroke-linecap', 'round');
        segment.setAttribute('opacity', '0');
        svg.appendChild(segment);
        segments.push(segment);
      }
      document.documentElement.appendChild(svg);

      const points: Array<{ x: number; y: number }> = [];
      const originalTransformOrigin = cursor.style.transformOrigin;
      const started = performance.now();
      const state = {
        frameId: 0,
        finished: false,
        lastPoint: { x: animation.startX, y: animation.startY },
        lastCenter: { x: animation.startX, y: animation.startY },
        ease(value: number) {
          return value * value * (3 - 2 * value);
        },
        contour(rect: DOMRect) {
          const centerX = rect.left + rect.width / 2;
          const centerY = rect.top + rect.height / 2;
          if (animation.shape === 'ring') {
            const availableX = Math.max(1, Math.min(centerX - 2, window.innerWidth - centerX - 2));
            const availableY = Math.max(1, Math.min(centerY - 2, window.innerHeight - centerY - 2));
            const radiusX = Math.min(rect.width / 2 + 10, availableX);
            const radiusY = Math.min(rect.height / 2 + 10, availableY);
            return `M ${centerX} ${centerY - radiusY} A ${radiusX} ${radiusY} 0 1 1 ${centerX} ${centerY + radiusY} A ${radiusX} ${radiusY} 0 1 1 ${centerX} ${centerY - radiusY}`;
          }

          const left = Math.max(2, rect.left - 8);
          const top = Math.max(2, rect.top - 8);
          const right = Math.min(window.innerWidth - 2, rect.right + 8);
          const bottom = Math.min(window.innerHeight - 2, rect.bottom + 8);
          const radius = Math.max(0, Math.min(8, (right - left) / 2, (bottom - top) / 2));
          const middle = (left + right) / 2;
          return `M ${middle} ${top} H ${right - radius} Q ${right} ${top} ${right} ${top + radius} V ${bottom - radius} Q ${right} ${bottom} ${right - radius} ${bottom} H ${left + radius} Q ${left} ${bottom} ${left} ${bottom - radius} V ${top + radius} Q ${left} ${top} ${left + radius} ${top} H ${middle} Z`;
        },
        drawTrail(point: { x: number; y: number } | undefined, fade: number) {
          if (point) {
            points.push(point);
            if (points.length > segments.length + 1) points.shift();
          }
          if (points.length < 2) return;

          trail.setAttribute('d', `M ${points.map((item) => `${item.x} ${item.y}`).join(' L ')}`);
          trail.setAttribute('opacity', `${0.18 * fade}`);
          const visible = Math.min(points.length - 1, segments.length);
          const first = points.length - visible - 1;
          for (let index = 0; index < segments.length; index++) {
            const segment = segments[index];
            if (index >= visible) {
              segment.setAttribute('opacity', '0');
              continue;
            }
            const from = points[first + index];
            const to = points[first + index + 1];
            segment.setAttribute('x1', `${from.x}`);
            segment.setAttribute('y1', `${from.y}`);
            segment.setAttribute('x2', `${to.x}`);
            segment.setAttribute('y2', `${to.y}`);
            segment.setAttribute('opacity', `${(0.08 + 0.7 * (index + 1) / visible) * fade}`);
          }
        },
        finish(x: number, y: number) {
          this.finished = true;
          cursor.style.transform = `translate(${x - animation.hotspotX}px, ${y - animation.hotspotY}px)`;
          cursor.style.transformOrigin = originalTransformOrigin;
        },
        tick(now: number) {
          if (state.finished) return;
          if (!target.isConnected) {
            svg.style.visibility = 'hidden';
            state.finished = true;
            return;
          }

          const rect = target.getBoundingClientRect();
          const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          state.lastCenter = center;
          svg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
          svg.style.visibility = rect.width > 0 && rect.height > 0 ? 'visible' : 'hidden';
          guide.setAttribute('d', state.contour(rect));
          const length = guide.getTotalLength();
          const elapsed = Math.min(animation.duration, Math.max(0, now - started));
          const approachEnd = animation.duration * 0.18;
          const traceEnd = animation.duration * 0.82;
          svg.setAttribute('data-phase', elapsed < approachEnd ? 'approach' : elapsed < traceEnd ? 'trace' : 'settle');
          let point: { x: number; y: number };
          let fade = 1;

          if (elapsed < approachEnd) {
            const amount = state.ease(elapsed / approachEnd);
            const perimeterStart = guide.getPointAtLength(0);
            point = {
              x: state.lastPoint.x + (perimeterStart.x - state.lastPoint.x) * amount,
              y: state.lastPoint.y + (perimeterStart.y - state.lastPoint.y) * amount
            };
          } else if (elapsed < traceEnd) {
            const amount = (elapsed - approachEnd) / (traceEnd - approachEnd);
            const perimeterPoint = guide.getPointAtLength(length * amount);
            point = { x: perimeterPoint.x, y: perimeterPoint.y };
          } else {
            const amount = state.ease((elapsed - traceEnd) / (animation.duration - traceEnd));
            const perimeterEnd = guide.getPointAtLength(length);
            point = {
              x: perimeterEnd.x + (center.x - perimeterEnd.x) * amount,
              y: perimeterEnd.y + (center.y - perimeterEnd.y) * amount
            };
            fade = 1 - amount;
          }

          if (elapsed >= approachEnd && elapsed <= traceEnd) state.drawTrail(point, 1);
          else state.drawTrail(undefined, fade);

          const dx = point.x - state.lastPoint.x;
          const dy = point.y - state.lastPoint.y;
          const angle = (Math.atan2(dy, dx) * 180) / Math.PI + animation.noseAngleOffset;
          cursor.style.transformOrigin = `${animation.hotspotX}px ${animation.hotspotY}px`;
          cursor.style.transform = `translate(${point.x - animation.hotspotX}px, ${point.y - animation.hotspotY}px) rotate(${angle}deg)`;
          state.lastPoint = point;

          if (elapsed >= animation.duration) state.finish(center.x, center.y);
          else state.frameId = requestAnimationFrame((frameTime) => state.tick(frameTime));
        },
        cleanup() {
          cancelAnimationFrame(state.frameId);
          const rect = target.isConnected ? target.getBoundingClientRect() : null;
          if (rect) state.lastCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          state.finish(state.lastCenter.x, state.lastCenter.y);
          svg.remove();
          return {
            x: state.lastCenter.x,
            y: state.lastCenter.y,
            opacity: Number(cursor.style.opacity || getComputedStyle(cursor).opacity || 1)
          };
        }
      };

      svg.__cleanup = state.cleanup;
      state.tick(started);
    }, {
      shape,
      duration: scaledDuration,
      startX: start.x,
      startY: start.y,
      hotspotX: CURSOR_HOTSPOT.x,
      hotspotY: CURSOR_HOTSPOT.y,
      noseAngleOffset: CURSOR_NOSE_ANGLE_OFFSET
    });

    await new Promise<void>((resolve) => setTimeout(resolve, scaledDuration));
    const finalPosition = await handle.page.evaluate(() => {
      const overlay = document.getElementById('__demorec_highlight') as (SVGSVGElement & {
        __cleanup?: () => { x: number; y: number; opacity: number };
      }) | null;
      return overlay?.__cleanup?.() ?? null;
    });
    if (finalPosition) await handle.cursor.setPosition(finalPosition.x, finalPosition.y, finalPosition.opacity);
  } catch (error) {
    throw new Error(
      `Unable to highlight "${selector}": ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }
}
