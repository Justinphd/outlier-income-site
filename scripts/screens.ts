// Screenshots of the key pages. Run `npm run build` first, then `npm run screens [path ...]`.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const types: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  let f = join('dist', decodeURIComponent(req.url!.split('?')[0]));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const paths = process.argv.slice(2).length ? process.argv.slice(2) : ['/', '/spyi/', '/funds/', '/episodes/', '/styleguide/'];
mkdirSync('screens', { recursive: true });
const browser = await chromium.launch();
for (const theme of ['dark', 'light'] as const)
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    page.on('pageerror', (e) => console.error('page error:', e.message));
    for (const p of paths) {
      await page.goto(base + p, { waitUntil: 'networkidle' });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 0) console.error(`${p} at ${width}px overflows by ${over}px`);
      await page.screenshot({ path: `screens/${p.replaceAll('/', '') || 'home'}-${width}-${theme}.png`, fullPage: true });
    }
    await page.close();
  }
await browser.close();
server.close();
