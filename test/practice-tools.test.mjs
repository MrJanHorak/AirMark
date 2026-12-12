import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { addDelivery, addRun, deliveryRuns, estimateSeconds, extractTypedMarks, measuredWpm, openDelivery, overallWpm, parseBackup, plannedSeconds, removeRun, sample, typicalSeconds } from '../model.mjs';
import { addPiece, addSharedSet, initialLibrary, parseLibrary, saveSet, setSeconds } from '../library.mjs';
import { decodePiece, decodeSet, encodePiece, encodeSet, shareCodeFrom } from '../share.mjs';
import { cleanText, docxText, poemFromFile, readZipEntry, titleFromName } from '../import.mjs';

const day = 86_400_000, t0 = Date.UTC(2026, 11, 1);
const roundTrip = value => parseBackup(JSON.parse(JSON.stringify(value)));
const longPiece = { version: 1, title: 'Long', text: Array(12).fill('one two three four five six seven eight nine ten').join('\n'), marks: [] };

test('runs are saved, capped at 30, survive backup, and can be removed', () => {
  let piece = sample;
  for (let i = 0; i < 33; i++) piece = addRun(piece, 20 + i, t0 + i * day);
  assert.equal(piece.runs.length, 30);
  assert.equal(piece.runs[0].seconds, 23);
  assert.deepEqual(roundTrip(piece).runs, piece.runs);
  assert.equal(removeRun(piece, piece.runs[0].at).runs.length, 29);
  assert.equal('runs' in removeRun(addRun(sample, 10, t0), t0), false);
  assert.throws(() => parseBackup({ ...sample, runs: [{ at: t0, seconds: 0 }] }));
});

test('usual length is the median of the last five runs, and drives planning', () => {
  let piece = longPiece;
  assert.equal(typicalSeconds(piece), null);
  assert.equal(plannedSeconds(piece, 120), estimateSeconds(piece, 120));
  for (const [i, s] of [99, 50, 52, 60, 48, 55].entries()) piece = addRun(piece, s, t0 + i);
  assert.equal(typicalSeconds(piece), 52);
  assert.equal(plannedSeconds(piece, 120), 52);
  assert.equal(measuredWpm(piece), Math.round(120 * 60 / 52));
  assert.equal(overallWpm([piece, longPiece]), measuredWpm(piece));
});

test('runs belong to the delivery they were timed under', () => {
  let piece = addRun(longPiece, 60, t0);              // before deliveries existed
  piece = addDelivery(piece, 'Fast');
  piece = addRun(piece, 40, t0 + 1);
  assert.deepEqual(deliveryRuns(piece).map(r => r.seconds), [40]);
  assert.equal(typicalSeconds(piece), 40);
  piece = openDelivery(piece, 0);
  assert.deepEqual(deliveryRuns(piece).map(r => r.seconds), [60]);
  assert.deepEqual(roundTrip(piece).runs, piece.runs);
});

test('sets can carry a limit and plan with real run times', () => {
  let book = addPiece(initialLibrary(), 'long', addRun(longPiece, 50, t0));
  book = saveSet(book, 'set-a', 'Friday', ['long', 'first-piece'], 180);
  assert.equal(book.sets[0].limit, 180);
  assert.deepEqual(parseLibrary(JSON.parse(JSON.stringify(book))), book);
  assert.equal(setSeconds(book, 'set-a', 120), 50 + estimateSeconds(sample, 120));
  assert.throws(() => parseLibrary({ ...book, sets: [{ ...book.sets[0], limit: 1 }] }));
});

test('shared sets round-trip without anyone’s practice history', async () => {
  const withRuns = addRun(sample, 30, t0);
  assert.equal('runs' in await decodePiece(await encodePiece(withRuns)), false);
  const code = await encodeSet('Friday', [withRuns, longPiece], 300);
  const shared = await decodeSet(code);
  assert.equal(shared.name, 'Friday');
  assert.equal(shared.limit, 300);
  assert.equal(shared.pieces.length, 2);
  assert.equal('runs' in shared.pieces[0], false);
  assert.deepEqual(shareCodeFrom('#set=' + code), { type: 'set', code });
  await assert.rejects(decodeSet(await encodePiece(sample)), 'a piece code is not a set');
  let n = 0;
  const book = addSharedSet(initialLibrary(), () => 'shared-' + n++, 'set-x', shared);
  assert.deepEqual(book.sets[0], { id: 'set-x', name: 'Friday', pieceIds: ['shared-0', 'shared-1'], limit: 300 });
  assert.equal(book.pieces.length, 3);
  assert.deepEqual(parseLibrary(JSON.parse(JSON.stringify(book))), book);
});

// A minimal .docx: a zip holding word/document.xml, built the way Word stores it.
function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = Buffer.from(name), data = deflateRawSync(Buffer.from(content));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(Buffer.byteLength(content), 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(8, 10);
    head.writeUInt32LE(data.length, 20); head.writeUInt32LE(Buffer.byteLength(content), 24);
    head.writeUInt16LE(nameBytes.length, 28); head.writeUInt32LE(offset, 42);
    parts.push(local, nameBytes, data);
    central.push(head, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, dir, end]));
}
const run = (text, props = '') => `<w:r>${props ? '<w:rPr>' + props + '</w:rPr>' : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const documentXml = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>
<w:p>${run('The porch light', '<w:b/>')}</w:p>
<w:p>${run('I kept the ')}${run('porch', '<w:u w:val="single"/>')}${run(' light on')}</w:p>
<w:p>${run('long after be')}${run('fore', '<w:b/>')}${run(' &amp; waiting.')}</w:p>
<w:p/>
<w:p>${run('In the morning,')}<w:r><w:tab/></w:r>${run('off', '<w:b w:val="0"/>')}</w:p>
</w:body></w:document>`;

test('Word files become lines, with underline and bold as typed stress', async () => {
  const bytes = zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': documentXml });
  assert.equal(new TextDecoder().decode(await readZipEntry(bytes, 'word/document.xml')), documentXml);
  const text = docxText(documentXml);
  assert.equal(text, 'The porch light\nI kept the *porch* light on\nlong after be*fore* & waiting.\n\nIn the morning,\toff');
  const marks = extractTypedMarks(text).marks;
  assert.deepEqual(marks, [{ line: 1, word: 3, kind: 'stress' }, { line: 2, word: 2, kind: 'stress', part: [2, 6] }]);
  const poem = await poemFromFile('the_porch-light.docx', bytes);
  assert.equal(poem.title, 'the porch-light');
  assert.ok(poem.text.startsWith('The porch light\n'));
  await assert.rejects(readZipEntry(new Uint8Array(40), 'word/document.xml'));
  await assert.rejects(readZipEntry(bytes, 'word/missing.xml'));
});

test('text files keep their words and spacing, minus a BOM and blank edges', async () => {
  assert.equal(cleanText('﻿\r\n\r\n  indented\r\nline\r\n\r\n'), '  indented\nline');
  const poem = await poemFromFile('Night shift.txt', new TextEncoder().encode('one\n\ntwo\n'));
  assert.deepEqual(poem, { version: 1, title: 'Night shift', text: 'one\n\ntwo', marks: [] });
  await assert.rejects(poemFromFile('empty.txt', new TextEncoder().encode('  \n ')), /no words/);
  await assert.rejects(poemFromFile('song.mp3', new Uint8Array(3)), /reads .txt/);
  assert.equal(titleFromName('a__b.md'), 'a b');
});
