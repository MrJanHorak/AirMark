// Browser smoke test: the main flows in a real Chromium, including working offline.
// Run with: npm i --no-save playwright && npx playwright install chromium && node --test e2e/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

let server, browser, base;
test.before(async () => {
  server = createServer(async (request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    try {
      const body = await readFile(join(root, path.endsWith('/') ? path + 'index.html' : path));
      response.writeHead(200, { 'content-type': types[extname(path)] ?? 'text/html' }).end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port + '/';
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); server?.close(); });

async function open(viewport = { width: 1280, height: 860 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(base);
  await page.locator('#score .word').first().waitFor();
  return { context, page, errors };
}
const firstLine = page => page.locator('#score .line').first();

test('marking, editing, deleting with undo', async () => {
  const { context, page, errors } = await open();
  await page.click('[data-cue=beat]');
  await firstLine(page).locator('.word').nth(2).click();
  assert.match(await page.textContent('#notice'), /Short pause added/);
  assert.equal(await firstLine(page).locator('.cue-beat').count(), 1);

  // Changing another word on the line keeps the new mark.
  await page.click('#edit');
  await page.fill('#draft-text', (await page.inputValue('#draft-text')).replace('porch light', 'porch lamp'));
  await page.click('#edit-form [type=submit]');
  assert.equal(await firstLine(page).locator('.cue-beat').count(), 1);

  await page.click('#new');
  await page.fill('#draft-title', 'Second');
  await page.fill('#draft-text', 'one two\n\nthree four');
  await page.click('#edit-form [type=submit]');
  assert.deepEqual(await page.locator('.piece-link').allTextContents(), ['The porch light', 'Second']);
  await page.click('.move >> nth=0');
  assert.deepEqual(await page.locator('.piece-link').allTextContents(), ['Second', 'The porch light']);

  await page.click('#edit');
  await page.click('#delete-piece');
  assert.deepEqual(await page.locator('.piece-link').allTextContents(), ['The porch light']);
  await page.click('#notice-action');
  assert.deepEqual(await page.locator('.piece-link').allTextContents(), ['Second', 'The porch light']);
  assert.equal(await page.textContent('#piece-title'), 'Second');

  // Everything survives a reload.
  await page.reload();
  await page.locator('#score .word').first().waitFor();
  assert.deepEqual(await page.locator('.piece-link').allTextContents(), ['Second', 'The porch light']);
  assert.deepEqual(errors, []);
  await context.close();
});

test('rehearsal scrolls, jumps a stanza on Page Down, and closes', async () => {
  const { context, page, errors } = await open();
  await page.click('#rehearse');
  assert.ok(await page.locator('#stage').evaluate(stage => stage.open));
  await page.click('#scroll-toggle');
  await page.waitForTimeout(800);
  const scrolled = await page.locator('#stage-reader').evaluate(reader => reader.scrollTop);
  assert.ok(scrolled > 0, 'the poem should be scrolling');
  await page.keyboard.press('PageDown');
  assert.ok(await page.locator('#stage-reader').evaluate(reader => reader.scrollTop) > scrolled + 20);
  await page.selectOption('#stage-mode', 'manual');
  await page.keyboard.press('PageDown');
  assert.equal(await page.textContent('#stage-count'), 'Stanza 2 of 2');
  await page.click('#close-stage');
  assert.equal(await page.locator('#stage').evaluate(stage => stage.open), false);
  assert.deepEqual(errors, []);
  await context.close();
});

test('opens with no network after one visit', async () => {
  const { context, page } = await open({ width: 390, height: 844 });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // the worker now controls the page and has cached every file
  await page.locator('#score .word').first().waitFor();
  await context.setOffline(true);
  await page.reload();
  await page.locator('#score .word').first().waitFor({ timeout: 5000 });
  assert.equal(await page.textContent('#piece-title'), 'The porch light');
  await context.close();
});
