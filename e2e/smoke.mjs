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

test('memorization mode hides words and a tap reveals one', async () => {
  const { context, page, errors } = await open();
  await page.click('#rehearse');
  await page.selectOption('#memory-level', '2');
  const first = page.locator('#stage-lines .line').first();
  assert.deepEqual(await first.locator('.memory').allTextContents(), ['I', 'k', 't', 'p', 'l', 'o']);
  await first.locator('.memory').nth(1).click();
  assert.equal(await first.locator('.memory').nth(1).textContent(), 'kept');
  await page.selectOption('#memory-level', '3');
  assert.equal(await page.locator('#stage-lines .memory.is-blank').count(), 18);
  assert.equal(await page.locator('#stage-lines .cue-mark').count(), 3, 'marks stay visible');
  await page.selectOption('#memory-level', '0');
  assert.equal(await page.locator('#stage-lines .memory').count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test('a saved run sets the usual length and offers your real pace', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(base);
  await page.locator('#score .word').first().waitFor();
  await page.click('#rehearse');
  await page.click('#pacing summary');
  assert.equal(await page.isHidden('#timer-save'), true);
  await page.click('#timer-toggle');
  await page.clock.runFor(12_000);
  await page.click('#timer-toggle');
  assert.equal(await page.textContent('#timer-save'), 'Save run (00:12)');
  await page.click('#timer-save');
  assert.equal(await page.isHidden('#timer-save'), true);
  await page.click('#close-stage');
  // The dialog's close event, which refreshes the page, arrives a moment later.
  await page.waitForFunction(() => /usually/.test(document.getElementById('piece-meta').textContent));
  assert.match(await page.textContent('#piece-meta'), /usually 0:12 in your runs/);
  assert.match(await page.textContent('#runs-summary'), /1 saved run, usually 0:12/);
  await page.click('#rehearse');
  assert.match(await page.textContent('#use-pace'), /Use my pace \(\d+\)/);
  await page.click('#use-pace');
  assert.equal(await page.isHidden('#use-pace'), true);
  await context.close();
});

test('a set with a limit can be shared and printed as a running order', async () => {
  const { context, page, errors } = await open();
  await page.click('#new-set');
  await page.fill('#set-name', 'Tight');
  await page.fill('#set-limit', '0:05');
  await page.selectOption('#set-add', { label: 'The porch light' });
  assert.match(await page.textContent('#set-total'), /over the 0:05 limit/);
  await page.evaluate(() => { window.print = () => {}; });
  await page.click('#set-print');
  assert.equal(await page.locator('#paper-copy .running-order tr').count(), 2);
  await page.click('#new-set');
  await page.fill('#set-name', 'Tight');
  await page.fill('#set-limit', '0:05');
  await page.selectOption('#set-add', { label: 'The porch light' });
  await page.click('#set-form [type=submit]');
  assert.match(await page.textContent('.set-meta'), /of 0:05$/);
  assert.ok(await page.locator('.set-meta.is-over').count());
  await page.click('.set-item .piece-link');
  await page.click('#set-share');
  await page.locator('#share-dialog[open]').waitFor();
  const link = await page.inputValue('#share-link');
  assert.match(link, /#set=1\./);
  const other = await browser.newContext();
  const reader = await other.newPage();
  await reader.goto(link.replace(/^https?:\/\/[^/]+\//, base));
  await reader.locator('#incoming-dialog[open]').waitFor();
  assert.match(await reader.textContent('#incoming-heading'), /the set “Tight”/);
  await reader.click('#incoming-add');
  assert.deepEqual(await reader.locator('.set-item .piece-link').allTextContents(), ['Tight']);
  assert.equal(await reader.locator('#piece-index .piece-link').count(), 2);
  assert.deepEqual(errors, []);
  await other.close();
  await context.close();
});

test('poems import from text and Word files', async () => {
  const { context, page, errors } = await open();
  const { deflateRawSync } = await import('node:zlib');
  const xml = '<w:document xmlns:w="x"><w:body><w:p><w:r><w:t>kept the </w:t></w:r><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>porch</w:t></w:r><w:r><w:t> light</w:t></w:r></w:p><w:p/><w:p><w:r><w:t>on</w:t></w:r></w:p></w:body></w:document>';
  const name = Buffer.from('word/document.xml'), data = deflateRawSync(Buffer.from(xml));
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18); local.writeUInt16LE(name.length, 26);
  const head = Buffer.alloc(46); head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(8, 10);
  head.writeUInt32LE(data.length, 20); head.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + data.length, 16);
  const docx = Buffer.concat([local, name, data, head, name, end]);
  await page.setInputFiles('#backup-input', [
    { name: 'Night shift.txt', mimeType: 'text/plain', buffer: Buffer.from('one two\n\nthree') },
    { name: 'Porch.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx },
    { name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('x') }
  ]);
  await page.waitForFunction(() => /Imported/.test(document.getElementById('notice').textContent));
  assert.match(await page.textContent('#notice'), /Imported 2 pieces\. Open Edit words to turn typed marks into marks\. Couldn’t import song\.mp3/);
  assert.deepEqual(await page.locator('#piece-index .piece-link').allTextContents(), ['The porch light', 'Night shift', 'Porch']);
  await page.click('#edit');
  assert.match(await page.textContent('#typed-marks-text'), /Turn 1 typed mark/);
  await page.click('#edit-form [type=submit]');
  assert.equal(await page.locator('#score .stressed').textContent(), 'porch');
  assert.deepEqual(errors, []);
  await context.close();
});
