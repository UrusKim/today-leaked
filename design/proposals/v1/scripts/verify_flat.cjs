const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const BASE = process.argv[2] || 'http://localhost:4331/';
const TAG = process.argv[3] || 'flat';
const OUT = String.raw`C:\gravity\today-leaked\design\proposals\v1\capture\flat`;
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const report = {};
  for (const vp of [
    { name: 'm390', width: 390, height: 844, dpr: 2, mobile: true },
    { name: 'd1440', width: 1440, height: 900, dpr: 1, mobile: false },
  ]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: vp.mobile });
    await ctx.addInitScript(() => { try { localStorage.setItem('today-leaked:pwa-dismissed:v1', '1'); } catch (e) {} });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + '?qa=' + Date.now(), { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, `${TAG}_${vp.name}.png`) });

    const audit = async () => page.evaluate(() => {
      const els = Array.from(document.querySelectorAll('body *'));
      const bordered = [], shadowed = [];
      for (const el of els) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none') continue;
        const bw = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== 'none');
        if (bw) bordered.push(el.className || el.tagName);
        if (cs.boxShadow && cs.boxShadow !== 'none') shadowed.push(el.className || el.tagName);
      }
      const icons = document.querySelectorAll('i.bi').length;
      const iconFontOk = (() => { const i = document.querySelector('i.bi'); if (!i) return false; return getComputedStyle(i, '::before').fontFamily.includes('bootstrap-icons'); })();
      const svgs = document.querySelectorAll('svg.lucide').length;
      const listBullets = Array.from(document.querySelectorAll('ul, ol')).filter((l) => getComputedStyle(l).listStyleType !== 'none').length;
      return { bordered: [...new Set(bordered)].slice(0, 15), borderedCount: bordered.length, shadowed: [...new Set(shadowed)].slice(0, 10), icons, iconFontOk, lucideSvgs: svgs, listBullets, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    const base = await audit();

    // expand a card + open board to audit more surfaces
    await page.locator('.card-more').nth(1).click();
    await page.waitForTimeout(300);
    await page.locator('.icard-drawer').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, `${TAG}_${vp.name}_expanded.png`) });
    const expanded = await audit();
    await page.locator('.bar-btn', { hasText: '필터' }).click();
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${TAG}_${vp.name}_filter.png`) });
    await page.locator('.bar-btn', { hasText: '필터' }).click();
    const boardBtn = vp.mobile ? page.locator('.dock-btn', { hasText: '게시판' }) : page.locator('.action-btn', { hasText: '게시판' });
    await boardBtn.click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, `${TAG}_${vp.name}_board.png`) });
    const board = await audit();
    report[vp.name] = { base, expanded: { borderedCount: expanded.borderedCount, bordered: expanded.bordered, shadowed: expanded.shadowed, listBullets: expanded.listBullets }, board: { borderedCount: board.borderedCount, bordered: board.bordered, shadowed: board.shadowed }, errors };
    await ctx.close();
  }
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
