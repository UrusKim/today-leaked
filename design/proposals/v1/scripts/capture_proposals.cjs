const { chromium } = require('playwright');
const path = require('path');
const OUT = String.raw`C:\gravity\today-leaked\design\proposals\v1\capture`;
const BASE = 'http://localhost:4330/design/proposals/v1/';
const pages = process.argv.slice(2).length ? process.argv.slice(2) : ['a-search-first', 'b-newsroom', 'c-dashboard'];

(async () => {
  const browser = await chromium.launch({ headless: true });
  const report = {};
  for (const name of pages) {
    for (const vp of [
      { tag: 'mobile', width: 390, height: 844, dpr: 2, mobile: true },
      { tag: 'desktop', width: 1440, height: 900, dpr: 1, mobile: false },
    ]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: vp.mobile });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(BASE + name + '.html', { waitUntil: 'networkidle' });
      await page.waitForTimeout(1200);
      await page.screenshot({ path: path.join(OUT, `${name}_${vp.tag}.png`) });
      const m = await page.evaluate(() => {
        const vh = innerHeight;
        const cards = Array.from(document.querySelectorAll('.card, .row')).filter((c) => c.getBoundingClientRect().bottom <= vh && c.getBoundingClientRect().top >= 0).length;
        const first = document.querySelector('.card, .row');
        const tapTargets = Array.from(document.querySelectorAll('button, a')).filter((b) => { const r = b.getBoundingClientRect(); return r.top < vh && r.bottom > 0 && r.width > 0; });
        const small = tapTargets.filter((b) => b.getBoundingClientRect().height < 36).length;
        return { overflow: document.documentElement.scrollWidth - innerWidth, firstItemTop: first ? Math.round(first.getBoundingClientRect().top) : null, itemsFullyInView: cards, tapTargets: tapTargets.length, tapUnder36: small };
      });
      if (vp.tag === 'mobile') {
        await page.evaluate(() => scrollTo(0, 700));
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(OUT, `${name}_mobile_scrolled.png`) });
      }
      report[`${name}_${vp.tag}`] = { ...m, errors };
      await ctx.close();
    }
  }
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
