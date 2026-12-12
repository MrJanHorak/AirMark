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

test('typed marks, a mark at the line start, and stress on part of a word', async () => {
  const { context, page, errors } = await open();
  await page.click('#new');
  await page.fill('#draft-title', 'Typed');
  await page.fill('#draft-text', 'the river / kept its *own* counsel //\n\n/ and I kept mine');
  assert.match(await page.textContent('#typed-marks-text'), /Turn 4 typed marks/);
  await page.click('#edit-form [type=submit]');
  assert.match(await page.textContent('#notice'), /4 typed marks placed/);
  assert.equal((await page.locator('#score .line').first().innerText()).replace(/^\d+\s*/, ''), 'the river/ kept its own counsel//');
  assert.equal(await page.locator('#score .stressed').textContent(), 'own');
  assert.equal(await page.locator('#score .line-start .cue-beat').count(), 1);

  // Place a breath at the start of line 1 with its line number.
  await page.click('[data-cue=breath]');
  await page.locator('#score button.line-num').first().click();
  assert.equal(await page.locator('#score .line').first().locator('.line-start .cue-breath').count(), 1);

  // Stress just "riv" of "river".
  await page.click('.breath-group:has([data-cue=stress]) summary');
  await page.click('[data-stress-mode=part]');
  await page.locator('#score .word', { hasText: 'river' }).click();
  await page.locator('#stress-letters .letter').nth(0).click();
  await page.locator('#stress-letters .letter').nth(2).click();
  await page.click('#stress-form [type=submit]');
  assert.deepEqual(await page.locator('#score .stressed').allTextContents(), ['riv', 'own']);
  assert.deepEqual(errors, []);
  await context.close();
});

test('time limits show on the piece and on the rehearsal timer', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(base);
  await page.locator('#score .word').first().waitFor();
  await page.click('#edit');
  await page.fill('#draft-limit', 'soon');
  await page.click('#edit-form [type=submit]');
  assert.match(await page.textContent('#edit-error'), /like 3:00/);
  await page.fill('#draft-limit', '0:20');
  await page.click('#edit-form [type=submit]');
  assert.match(await page.textContent('#piece-meta'), /within the 0:20 limit/);
  await page.click('#rehearse');
  await page.click('#pacing summary');
  assert.equal(await page.textContent('#timer-limit'), 'Limit 00:20');
  await page.click('#timer-toggle');
  await page.clock.runFor(6_000);
  assert.equal(await page.getAttribute('#timer-display', 'data-limit'), 'near');
  await page.clock.runFor(15_000);
  assert.equal(await page.getAttribute('#timer-display', 'data-limit'), 'over');
  assert.match(await page.textContent('#timer-alert'), /Over the time limit/);
  await context.close();
});

test('deliveries keep separate marks for the same words', async () => {
  const { context, page, errors } = await open();
  const marks = () => page.locator('#score .cue-mark, #score .stressed').count();
  const before = await marks();
  await page.click('#delivery-bar .text-button');
  await page.fill('#delivery-name', 'Slow');
  await page.check('input[name=delivery-start][value=blank]');
  await page.click('#delivery-form [type=submit]');
  assert.equal(await marks(), 0);
  await page.click('[data-cue=beat]');
  await page.locator('#score .word').first().click();
  assert.equal(await marks(), 1);
  await page.selectOption('#delivery-select', '0');
  assert.equal(await marks(), before);
  await page.selectOption('#delivery-select', '1');
  assert.equal(await marks(), 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test('a set rehearses its pieces as one run with titles', async () => {
  const { context, page, errors } = await open();
  await page.click('#new');
  await page.fill('#draft-title', 'Second');
  await page.fill('#draft-text', 'one two\n\nthree four');
  await page.click('#edit-form [type=submit]');
  await page.click('#new-set');
  await page.fill('#set-name', 'Friday');
  await page.selectOption('#set-add', { label: 'Second' });
  await page.selectOption('#set-add', { label: 'The porch light' });
  assert.match(await page.textContent('#set-total'), /About \d+:\d\d in all/);
  await page.click('#set-form [type=submit]');
  assert.match(await page.textContent('.set-meta'), /^2 pieces, about /);
  await page.click('.set-item .text-button');
  assert.deepEqual(await page.locator('#stage-lines .run-title').allTextContents(), ['Second', 'The porch light']);
  assert.equal(await page.textContent('#stage-title'), 'Friday');
  await page.selectOption('#stage-mode', 'manual');
  assert.equal(await page.textContent('#stage-count'), 'Stanza 1 of 4');
  assert.deepEqual(errors, []);
  await context.close();
});

test('a share link adds the piece on another device', async () => {
  const { context, page } = await open();
  await page.click('#share');
  await page.locator('#share-dialog[open]').waitFor();
  const link = await page.inputValue('#share-link');
  assert.match(link, /#piece=1\.[A-Za-z0-9_-]+$/);
  await context.close();
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const reader = await other.newPage();
  await reader.goto(link.replace(/^https?:\/\/[^/]+\//, base));
  await reader.locator('#incoming-dialog[open]').waitFor();
  assert.match(await reader.textContent('#incoming-heading'), /The porch light/);
  await reader.click('#incoming-add');
  await reader.click('#library-toggle');
  assert.deepEqual(await reader.locator('.piece-link').allTextContents(), ['The porch light', 'The porch light']);
  assert.equal(new URL(reader.url()).hash, '');
  await other.close();
});
