import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Browser, Page } from 'playwright';
import type { Server } from 'node:http';
import { launch, openPage, startServer } from './harness';
import { encodeArchitecture } from '../../src/sim/model';
import { SCENARIOS } from '../../src/sim/scenarios';

let browser: Browser;
let server: Server;
let base: string;

before(async () => {
  ({ server, url: base } = await startServer());
  browser = await launch();
});
after(async () => {
  await browser.close();
  server.close();
});

const simSeconds = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __systemlab: { state: { simNow: number } } }).__systemlab.state.simNow / 1000);

async function runFor(page: Page, seconds: number): Promise<void> {
  await page.click('[data-speed="16"]');
  if ((await page.getAttribute('#btn-play', 'aria-pressed')) !== 'true') await page.click('#btn-play');
  await page.waitForFunction(
    (s) => (window as unknown as { __systemlab: { state: { simNow: number } } }).__systemlab.state.simNow >= s * 1000,
    seconds,
    {
      timeout: 60000,
    },
  );
}

describe('SystemLab', () => {
  test('opens the first scenario in English, simulates, and labels metrics as simulated', async () => {
    const { page, errors } = await openPage(browser, base);
    assert.equal(await page.getAttribute('html', 'lang'), 'en');
    assert.equal(await page.inputValue('#arch-name'), 'One server');
    assert.match((await page.textContent('.badge-sim')) ?? '', /Simulated/);
    await runFor(page, 20);
    const metrics = (await page.textContent('#metrics')) ?? '';
    assert.match(metrics, /req\/s/);
    assert.equal(await page.textContent('.goal-status b'), 'Not yet');
    assert.ok(await page.locator('[data-node="api"] .bar.hot').count(), 'the lone API is saturated');
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('the reference solution meets the goal', async () => {
    const { page, errors } = await openPage(browser, `${base}?s=cache`);
    await page.click('#btn-solve');
    await runFor(page, 25);
    await page.waitForFunction(() => document.querySelector('.goal-status b')?.textContent === 'Goal met', null, {
      timeout: 20000,
    });
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('build by hand: add from the palette, connect by dragging, tune in the inspector', async () => {
    const { page, errors } = await openPage(browser, base);
    await page.click('#file-menu summary');
    await page.click('#m-new');
    assert.equal(await page.isVisible('#empty'), true);
    await page.click('#palette [data-kind="client"]');
    await page.click('#palette [data-kind="service"]');
    const ids = await page.$$eval('[data-node]', (els) => els.map((e) => (e as SVGElement).dataset.node!));
    assert.equal(ids.length, 2);
    // Move the service away from the client so both are visible, then drag a connection port to it.
    const svc = page.locator(`[data-node="${ids[1]}"] .card:not(.back)`);
    const box = (await svc.boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(box.x + 360, box.y + 30, { steps: 8 });
    await page.mouse.up();
    const port = (await page.locator(`[data-node="${ids[0]}"] .port`).boundingBox())!;
    const target = (await svc.boundingBox())!;
    await page.mouse.move(port.x + port.width / 2, port.y + port.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + 50, target.y + 40, { steps: 10 });
    await page.mouse.up();
    assert.equal(await page.locator('[data-edge]').count(), 1);
    await page.click(`[data-node="${ids[1]}"] .card:not(.back)`);
    await page.fill('[data-param="instances"]', '4');
    await page.dispatchEvent('[data-param="instances"]', 'change');
    await page.waitForFunction(
      (id) => document.querySelector(`[data-node="${id}"] .n-mult`)?.textContent?.includes('×4'),
      ids[1],
    );
    await runFor(page, 5);
    assert.match((await page.textContent('#metrics')) ?? '', /\d/);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('failure injection marks the node down and logs the event', async () => {
    const { page, errors } = await openPage(browser, `${base}?s=scale`);
    await runFor(page, 4);
    await page.click('[data-node="api1"] .card:not(.back)');
    await page.click('#insp-fail');
    await page.waitForSelector('[data-node="api1"].is-down');
    await page.waitForFunction(() => /API 1 failed/.test(document.querySelector('#log')?.textContent ?? ''));
    await page.click('#insp-fail');
    await page.waitForSelector('[data-node="api1"]:not(.is-down)');
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('scripted failover promotes a replica', async () => {
    const { page } = await openPage(browser, `${base}?s=replicas`);
    await page.click('#btn-solve');
    await runFor(page, 24);
    const log = (await page.textContent('#log')) ?? '';
    assert.match(log, /primary lost, promoting a replica/);
    assert.match(log, /replica promoted/);
    await page.close();
  });

  test('export, import and share links round-trip the architecture', async () => {
    const { page, errors } = await openPage(browser, `${base}?s=queue`);
    await page.click('#file-menu summary');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#m-export')]);
    const json = JSON.parse(readFileSync((await download.path())!, 'utf8'));
    assert.equal(json.nodes.length, 4);
    await page.click('#file-menu summary');
    await page.click('#m-new');
    assert.equal(await page.locator('[data-node]').count(), 0);
    await page.setInputFiles('#file-input', {
      name: 'a.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(json)),
    });
    await page.waitForFunction(() => document.querySelectorAll('[data-node]').length === 4);
    await page.setInputFiles('#file-input', {
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version":9}'),
    });
    await page.waitForFunction(() => /Import failed/.test(document.querySelector('#toast')?.textContent ?? ''));
    await page.close();

    const arch = { ...SCENARIOS[1]!.arch, name: 'Shared ✦' };
    const shared = await openPage(browser, `${base}#a=${encodeArchitecture(arch)}`);
    await shared.page.waitForFunction(() => document.querySelectorAll('[data-node]').length === 6);
    assert.equal(await shared.page.inputValue('#arch-name'), 'Shared ✦');
    const broken = await openPage(browser, `${base}#a=not-base64!!`);
    await broken.page.waitForFunction(() => /invalid/.test(document.querySelector('#toast')?.textContent ?? ''));
    assert.deepEqual([...errors, ...shared.errors], []);
    await shared.page.close();
    await broken.page.close();
  });

  test('compare runs two architectures under the same traffic', async () => {
    const { page, errors } = await openPage(browser, `${base}?s=single`);
    await page.click('#btn-compare');
    await page.click('#save-a');
    await page.click('[data-close]:visible');
    await page.click('#btn-solve');
    await page.click('#btn-compare');
    await page.click('#save-b');
    await page.click('#cmp-run');
    await page.waitForSelector('#cmp-result table', { timeout: 30000 });
    assert.equal(await page.locator('#cmp-result .chart').count(), 2);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('English by default; the language menu translates, persists and is shareable', async () => {
    const { page, errors } = await openPage(browser, `${base}?s=single`);
    assert.equal(await page.textContent('#lang-code'), 'EN');
    assert.equal(await page.locator('#lang-select option').count(), 12);
    await page.selectOption('#lang-select', 'fr');
    assert.equal(await page.getAttribute('html', 'lang'), 'fr');
    assert.equal(await page.textContent('#btn-scenarios'), 'Scénarios');
    assert.equal(await page.inputValue('#arch-name'), 'Un seul serveur');
    assert.match((await page.textContent('#palette')) ?? '', /Répartiteur de charge/);
    assert.equal(new URL(page.url()).searchParams.get('lang'), 'fr');
    await page.reload();
    assert.equal(await page.textContent('#lang-code'), 'FR');
    await page.selectOption('#lang-select', 'en');
    assert.equal(await page.textContent('#btn-scenarios'), 'Scenarios');
    assert.equal(new URL(page.url()).searchParams.get('lang'), null);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('every language opens from ?lang=, Arabic right to left', async () => {
    const want = {
      es: 'Escenarios',
      'es-419': 'Escenarios',
      pt: 'Cenários',
      it: 'Scenari',
      de: 'Szenarien',
      sv: 'Scenarier',
      no: 'Scenarioer',
      ar: 'السيناريوهات',
      ja: 'シナリオ',
      zh: '场景',
    };
    for (const [l, label] of Object.entries(want)) {
      const { page, errors } = await openPage(browser, `${base}?s=single&lang=${l}`);
      assert.equal(await page.getAttribute('html', 'lang'), l);
      assert.equal(await page.getAttribute('html', 'dir'), l === 'ar' ? 'rtl' : 'ltr');
      assert.equal((await page.textContent('#btn-scenarios'))?.trim(), label, l);
      assert.deepEqual(errors, [], l);
      await page.close();
    }
  });

  test('first visit shows onboarding; keyboard shortcuts work', async () => {
    const { page, errors } = await openPage(browser, base, { onboarding: true });
    assert.equal(await page.isVisible('#onboard'), true);
    await page.click('#onboard-ok');
    assert.equal(await page.getAttribute('#btn-play', 'aria-pressed'), 'true');
    await page.keyboard.press('Space');
    assert.equal(await page.getAttribute('#btn-play', 'aria-pressed'), 'false');
    await page.focus('#palette [data-kind="cache"]');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.node.kind-cache').count(), 1);
    await page.keyboard.press('Delete');
    assert.equal(await page.locator('.node.kind-cache').count(), 0);
    assert.ok((await simSeconds(page)) >= 0);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('mobile layout has no horizontal overflow', async () => {
    const { page, errors } = await openPage(browser, `${base}?s=scale`, { width: 390, height: 844 });
    await page.waitForSelector('[data-node="lb"]');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 0, `overflow ${overflow}px`);
    assert.equal(await page.isVisible('#btn-play'), true);
    assert.deepEqual(errors, []);
    await page.close();
  });
});
