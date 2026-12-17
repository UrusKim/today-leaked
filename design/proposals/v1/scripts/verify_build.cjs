const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const BASE = process.argv[2] || 'http://localhost:4331/';
const TAG = process.argv[3] || 'local';
const OUT = String.raw`C:\gravity\today-leaked\design\proposals\v1\capture\build`;
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const report = {};
  for (const vp of [
    { name: 'm360', width: 360, height: 780, dpr: 2, mobile: true },
    { name: 'm390', width: 390, height: 844, dpr: 2, mobile: true },
    { name: 'd1440', width: 1440, height: 900, dpr: 1, mobile: false },
  ]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: vp.mobile });
    // Suppress first-visit install banner for clean measurement
    await ctx.addInitScript(() => { try { localStorage.setItem('today-leaked:pwa-dismissed:v1', '1'); } catch (e) {} });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/firebase|googletagmanager|analytics|net::/i.test(m.text())) errors.push(m.text()); });
    await page.goto(BASE + '?qa=' + Date.now(), { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, `${TAG}_${vp.name}.png`) });

    const m = await page.evaluate(() => {
      const vh = innerHeight;
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top), h: Math.round(b.height) }; };
      const dock = document.querySelector('.mobile-dock');
      const dockTop = dock && getComputedStyle(dock).display !== 'none' ? dock.getBoundingClientRect().top : vh;
      const cards = Array.from(document.querySelectorAll('.icard'));
      const btns = Array.from(document.querySelectorAll('button, a')).filter((b) => { const x = b.getBoundingClientRect(); return x.top < vh && x.bottom > 0 && x.width > 0 && getComputedStyle(b).visibility !== 'hidden'; });
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        firstCard: r('.icard'),
        cardsFullyVisible: cards.filter((c) => { const b = c.getBoundingClientRect(); return b.top >= 0 && b.bottom <= dockTop; }).length,
        dockVisible: dockTop < vh,
        headerActionsVisible: !!document.querySelector('.action-grid') && getComputedStyle(document.querySelector('.action-grid')).display !== 'none',
        filterRowHeight: r('.filter-row')?.h,
        tapUnder36: btns.filter((b) => b.getBoundingClientRect().height < 36).map((b) => b.className || b.tagName).slice(0, 12),
        tapTotal: btns.length,
        lagChips: document.querySelectorAll('.icard-lag').length,
        quickChips: Array.from(document.querySelectorAll('.quick-chip')).map((b) => b.textContent.trim()),
        jeonche: Array.from(document.querySelectorAll('button')).filter((b) => b.getBoundingClientRect().top < vh && /^전체/.test(b.textContent.trim())).length,
      };
    });

    // Interaction: quick chip search
    const chip = page.locator('.quick-chip').first();
    let chipResult = null;
    if (await chip.count()) {
      const label = (await chip.textContent()).trim();
      await chip.click();
      await page.waitForTimeout(300);
      chipResult = await page.evaluate(() => ({ line: document.querySelector('.search-result-line')?.textContent?.trim(), first: document.querySelector('.icard-title')?.textContent?.trim() }));
      chipResult.label = label;
      await chip.click();
      await page.waitForTimeout(200);
    }

    // Interaction: filter panel + sort toggle + gangnam lag
    await page.fill('#service-search', '강남언니');
    await page.waitForTimeout(300);
    const gangnam = await page.evaluate(() => ({ month: document.querySelector('.month-badge')?.textContent?.trim(), meta: document.querySelector('.icard-meta')?.textContent?.replace(/\s+/g, ' ').trim() }));
    await page.locator('.bar-btn', { hasText: '발생일순' }).click();
    await page.waitForTimeout(300);
    const gangnamAnn = await page.evaluate(() => ({ month: document.querySelector('.month-badge')?.textContent?.trim(), meta: document.querySelector('.icard-meta')?.textContent?.replace(/\s+/g, ' ').trim() }));
    await page.locator('.bar-btn', { hasText: '보도일순' }).click();
    await page.fill('#service-search', '');
    await page.locator('.bar-btn', { hasText: '필터' }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${TAG}_${vp.name}_filter.png`) });
    const overflowFilter = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.locator('.bar-btn', { hasText: '필터' }).click();

    if (vp.mobile) {
      await page.evaluate(() => scrollTo(0, 1400));
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `${TAG}_${vp.name}_scrolled.png`) });
      // Expand a card
      const more = page.locator('.card-more').nth(2);
      await more.scrollIntoViewIfNeeded();
      await more.click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `${TAG}_${vp.name}_expanded.png`) });
    }

    report[vp.name] = { ...m, chipResult, gangnam, gangnamAnn, overflowFilter, errors };
    await ctx.close();
  }
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
