const { chromium } = require('playwright');
const path = require('path');
const OUT = String.raw`C:\gravity\today-leaked\design\proposals\v1\capture`;
const URL = 'https://today-leaked.web.app/?audit=' + Date.now();

(async () => {
  const fs = require('fs');
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const result = {};

  for (const vp of [
    { name: 'mobile', width: 390, height: 844, dpr: 2 },
    { name: 'desktop', width: 1440, height: 900, dpr: 1 },
  ]) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: vp.dpr,
      isMobile: vp.name === 'mobile',
      hasTouch: vp.name === 'mobile',
    });
    const page = await ctx.newPage();
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    // AS-IS with install banner (first visit)
    await page.screenshot({ path: path.join(OUT, `asis_${vp.name}_first.png`) });

    const m = await page.evaluate(() => {
      const vh = window.innerHeight;
      const rect = (s) => {
        const el = document.querySelector(s);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) };
      };
      const firstCard = rect('.icard');
      const cardsInView = Array.from(document.querySelectorAll('.icard')).filter(
        (c) => c.getBoundingClientRect().bottom <= vh
      ).length;
      const cardsStartingInView = Array.from(document.querySelectorAll('.icard')).filter(
        (c) => c.getBoundingClientRect().top < vh
      ).length;
      // Small font audit
      const all = Array.from(document.querySelectorAll('body *')).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top < vh && r.bottom > 0 && el.childNodes.length && Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
      });
      const sizes = {};
      let redCount = 0;
      for (const el of all) {
        const cs = getComputedStyle(el);
        const fs = Math.round(parseFloat(cs.fontSize) * 2) / 2;
        sizes[fs] = (sizes[fs] || 0) + 1;
        const c = cs.color + '|' + cs.backgroundColor;
        if (/217, 38, 28|215, 0, 17/.test(c)) redCount++;
      }
      const buttons = Array.from(document.querySelectorAll('button, a')).filter((b) => {
        const r = b.getBoundingClientRect();
        return r.top < vh && r.bottom > 0 && r.width > 0;
      });
      const tapSmall = buttons.filter((b) => b.getBoundingClientRect().height < 32).length;
      const zenCount = Array.from(document.querySelectorAll('button')).filter(
        (b) => b.getBoundingClientRect().top < vh && b.textContent.trim().startsWith('전체')
      ).length;
      return {
        vh,
        ticker: rect('.ticker-bar'),
        hero: rect('.hero-header'),
        filter: rect('.filter-shell'),
        firstCard,
        cardsFullyInView: cardsInView,
        cardsStartingInView,
        fontSizes: sizes,
        redElementsInView: redCount,
        interactiveInView: buttons.length,
        tapTargetsUnder32px: tapSmall,
        buttonsLabeledJeonche: zenCount,
      };
    });
    result[vp.name] = m;

    // Dismiss install banner and capture again + scrolled state
    const close = page.locator('.install-close');
    if (await close.count()) await close.first().click().catch(() => {});
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `asis_${vp.name}_clean.png`) });
    if (vp.name === 'mobile') {
      await page.screenshot({ path: path.join(OUT, `asis_mobile_full.png`), fullPage: false, clip: undefined });
      await page.evaluate(() => window.scrollTo(0, 900));
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `asis_mobile_scrolled.png`) });
    }
    await ctx.close();
  }
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})();
