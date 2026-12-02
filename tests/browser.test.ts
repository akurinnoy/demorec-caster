import { describe, it, expect } from 'vitest';
import { estimateTabCenterX, estimateTabWidth } from '../src/browser.js';

describe('estimateTabCenterX', () => {
  it('centers each tab in the 1280px strip', () => {
    expect(estimateTabCenterX(0, 2, 1280)).toBe(250);
    expect(estimateTabCenterX(1, 2, 1280)).toBe(485);
  });

  it('shrinks tabs below the max width when many are open', () => {
    expect(estimateTabCenterX(1, 10, 1280)).toBe(135 + 108 + 5 + 54);
    expect(estimateTabWidth(10, 1280)).toBe(108);
  });

  it('keeps tab width between the Chrome minimum and maximum', () => {
    expect(estimateTabWidth(2, 1280)).toBe(230);
    expect(estimateTabWidth(30, 600)).toBe(76);
  });

  it('keeps centers inside the window', () => {
    expect(estimateTabCenterX(0, 30, 600)).toBeGreaterThanOrEqual(4);
    expect(estimateTabCenterX(29, 30, 600)).toBeLessThanOrEqual(596);
  });
});
