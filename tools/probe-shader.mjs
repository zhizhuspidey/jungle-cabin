// 临时探针：抓全量 shader 报错
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const q = process.argv[2] || 'day=1&fog=0';

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--use-angle=d3d11', '--ignore-gpu-blocklist'],
  defaultViewport: { width: 900, height: 600 },
});
const page = await browser.newPage();
page.on('console', async m => {
  if (m.type() === 'error' || m.type() === 'warning') {
    const txt = m.text();
    if (txt.includes('ERROR') || txt.includes('Shader') || txt.includes('THREE')) {
      console.log('=== ' + m.type() + ' ===');
      console.log(txt.slice(0, 4000));
      try {
        for (const a of (m.args() || [])) {
          const v = await a.jsonValue().catch(() => null);
          if (v && typeof v === 'string' && v.length > txt.length) console.log('ARG>>\n' + v.slice(0, 6000));
        }
      } catch {}
    }
  }
});
page.on('pageerror', e => console.log('PAGEERROR ' + String(e).slice(0, 2000)));
await page.goto(`file:///${ROOT}/index.html?${q}&nolock=1`, { waitUntil: 'load', timeout: 60000 });
await new Promise(r => setTimeout(r, 6000));
await browser.close();
console.log('probe done');
