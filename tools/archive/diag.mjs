import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1200, height: 700 },
});
const page = await browser.newPage();
page.on('console', m => console.log('[console]', m.type(), m.text().slice(0, 500)));
page.on('pageerror', e => console.log('[PAGEERROR]', String(e).slice(0, 800)));
page.on('requestfailed', r => console.log('[REQFAIL]', r.url().slice(0, 120), r.failure()?.errorText));
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1', { waitUntil: 'load', timeout: 60000 });
await new Promise(r => setTimeout(r, 6000));
const st = await page.evaluate(() => ({
  ready: !!window.__READY,
  hasScene: !!window.__scene,
  bootHidden: document.getElementById('boot')?.className,
  frameCount: window.__frames ?? null,
}));
console.log('STATE', JSON.stringify(st));
await browser.close();