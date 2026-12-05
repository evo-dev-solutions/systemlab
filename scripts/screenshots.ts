// Regenerates the README screenshots and the social card from the built app (run `npm run build` first).
// Usage: npx tsx scripts/screenshots.ts
import { readFileSync } from 'node:fs';
import { launch, openPage, startServer } from '../tests/e2e/harness';

const { server, url } = await startServer();
const browser = await launch();
const until = (s: number) =>
  (window as unknown as { __systemlab: { state: { simNow: number } } }).__systemlab.state.simNow >= s * 1000;
try {
  // 1. A load-balanced system losing a server, mid-incident.
  const { page } = await openPage(browser, `${url}?s=scale`, { width: 1600, height: 900 });
  await page.click('[data-speed="4"]');
  await page.click('#btn-play');
  await page.waitForFunction(until, 19, { timeout: 60000 });
  await page.click('[data-speed="1"]');
  await page.click('[data-node="lb"] .card:not(.back)');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'docs/screenshot-incident.jpg', type: 'jpeg', quality: 86 });

  // 2. Compare: one server versus the reference solution.
  await page.goto(`${url}?s=single`);
  await page.click('#btn-compare');
  await page.click('#save-a');
  await page.click('[data-close]:visible');
  await page.click('#btn-solve');
  await page.click('#btn-compare');
  await page.click('#save-b');
  await page.click('#cmp-run');
  await page.waitForSelector('#cmp-result table', { timeout: 30000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'docs/screenshot-compare.jpg', type: 'jpeg', quality: 86 });
  await page.close();

  // 3. Social card (1200x630): branded composition around the incident screenshot.
  const shot = readFileSync('docs/screenshot-incident.jpg').toString('base64');
  const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await card.setContent(`<!doctype html><html><body style="margin:0;width:1200px;height:630px;overflow:hidden;background:#0a1a2f;font-family:Inter,system-ui,sans-serif;color:#e6f3ff">
    <div style="position:absolute;inset:0;background-image:linear-gradient(rgba(120,200,255,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(120,200,255,.08) 1px,transparent 1px);background-size:30px 30px"></div>
    <div style="position:absolute;left:64px;top:70px;width:470px">
      <div style="font:700 15px ui-monospace,Menlo,monospace;letter-spacing:.18em;color:#5ee7ff;text-transform:uppercase">Evo Dev Solutions</div>
      <div style="font-size:72px;font-weight:800;letter-spacing:-.02em;margin:18px 0 10px">SystemLab</div>
      <div style="font-size:31px;line-height:1.2;font-weight:600">Draw it. Break it.<br>Fix it.</div>
      <div style="font-size:19px;line-height:1.45;color:#8fb0cf;margin-top:22px">Load balancers, caches, replicas, queues and failures, simulated live in your browser.</div>
      <div style="display:inline-block;margin-top:30px;padding:8px 14px;border:1px solid rgba(255,191,90,.6);border-radius:999px;color:#ffbf5a;font:700 13px ui-monospace,Menlo,monospace;letter-spacing:.12em">● SIMULATED METRICS</div>
    </div>
    <img src="data:image/jpeg;base64,${shot}" style="position:absolute;left:575px;top:84px;width:820px;border-radius:14px;border:1px solid rgba(94,231,255,.35);box-shadow:0 30px 80px rgba(0,0,0,.5)">
  </body></html>`);
  await card.screenshot({ path: 'public/social-card.jpg', type: 'jpeg', quality: 88 });
  await card.close();
} finally {
  await browser.close();
  server.close();
}
