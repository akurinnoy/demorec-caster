import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { VirtualCursor, CURSOR_INIT_SCRIPT, type CursorPosition } from './cursor.js';

export interface TabHandle {
  page: Page;
  cursor: VirtualCursor;
}

export interface BrowserLaunchOptions {
  width?: number;
  height?: number;
  menuBarOffset?: number;
  headless?: boolean;
}

export class BrowserManager {
  public browser: Browser | null = null;
  public context: BrowserContext | null = null;
  public tabs: Map<string, TabHandle> = new Map();
  public activeTabId: string | null = null;
  public cursorPos: CursorPosition = { x: 100, y: 100 };
  public clipboardText = '';

  /**
   * Launches headful Chromium configured at fixed screen position with infobars disabled.
   */
  async launch(options: BrowserLaunchOptions = {}): Promise<void> {
    const width = options.width ?? 1920;
    const height = options.height ?? 1080;
    const menuBarOffset = options.menuBarOffset ?? 25;
    const headless = options.headless ?? false;

    this.browser = await chromium.launch({
      headless,
      args: [
        `--window-position=0,${menuBarOffset}`,
        `--window-size=${width},${height}`,
        '--force-device-scale-factor=1',
        '--disable-infobars',
        '--no-default-browser-check'
      ]
    });

    this.context = await this.browser.newContext({
      viewport: { width, height },
      permissions: ['clipboard-read', 'clipboard-write']
    });
  }

  /**
   * Opens a new tab, injects the virtual cursor layer, and navigates to the designated URL.
   */
  async openTab(id: string, url: string): Promise<TabHandle> {
    if (!this.context) {
      throw new Error('BrowserManager has not been launched.');
    }

    const page = await this.context.newPage();
    await page.addInitScript(CURSOR_INIT_SCRIPT);

    const cursor = new VirtualCursor(page, this.cursorPos);
    const handle: TabHandle = { page, cursor };
    this.tabs.set(id, handle);
    this.activeTabId = id;

    await page.goto(url, { waitUntil: 'domcontentloaded' });
    return handle;
  }

  /**
   * Switches active tab with a smooth in-viewport glide to the top margin and fade transition.
   */
  async switchTab(targetId: string, speedMultiplier = 1): Promise<TabHandle> {
    const targetHandle = this.tabs.get(targetId);
    if (!targetHandle) {
      throw new Error(`Target tab "${targetId}" does not exist.`);
    }

    const fadeDuration = Math.max(20, Math.round(150 / Math.max(0.1, speedMultiplier)));

    if (this.activeTabId && this.tabs.has(this.activeTabId)) {
      const activeHandle = this.tabs.get(this.activeTabId)!;
      this.cursorPos = activeHandle.cursor.getLocation();

      // Glide to top edge and fade out
      await activeHandle.cursor.glideTo(this.cursorPos.x, 0, speedMultiplier);
      await activeHandle.cursor.fadeOut(fadeDuration);
    }

    // Bring target page to front
    await targetHandle.page.bringToFront();
    this.activeTabId = targetId;

    // Position cursor at top edge on target page and fade in
    await targetHandle.cursor.setPosition(this.cursorPos.x, 0, 0);
    await targetHandle.cursor.fadeIn(fadeDuration);

    return targetHandle;
  }

  /**
   * Returns the currently active tab handle.
   */
  getActive(): TabHandle {
    if (!this.activeTabId || !this.tabs.has(this.activeTabId)) {
      throw new Error('No active tab is currently open.');
    }
    return this.tabs.get(this.activeTabId)!;
  }

  /**
   * Retrieves the exact screen coordinates and dimensions of the outer Chromium window.
   */
  async getWindowBounds(): Promise<{ x: number; y: number; width: number; height: number }> {
    const active = this.getActive();
    return await active.page.evaluate(() => ({
      x: window.screenX,
      y: window.screenY,
      width: window.outerWidth,
      height: window.outerHeight
    }));
  }

  /**
   * Closes all pages and terminates the browser instance.
   */
  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.context = null;
      this.tabs.clear();
      this.activeTabId = null;
    }
  }
}
