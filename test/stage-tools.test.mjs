import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDelivery, currentDelivery, deliveryNames, estimateSeconds, extractTypedMarks, mergeMarks, openDelivery,
  parseBackup, parseLimit, removeDelivery, renameDelivery, revise, sample, setStressPart, toggleCue, withLimit
} from '../model.mjs';
import { addPiece, composeSet, initialLibrary, parseLibrary, removePiece, removeSet, saveSet, setSeconds } from '../library.mjs';
import { decodePiece, encodePiece, shareCodeFrom } from '../share.mjs';

const roundTrip = value => parseBackup(JSON.parse(JSON.stringify(value)));

test('time limits parse as m:ss or minutes and survive a backup', () => {
  assert.equal(parseLimit('3:00'), 180);
  assert.equal(parseLimit('2.5'), 150);
  assert.equal(parseLimit(' 4 '), 240);
  assert.equal(parseLimit(''), null);
  assert.equal(parseLimit('3:75'), undefined);
  assert.equal(parseLimit('soon'), undefined);
  assert.equal(parseLimit('0:02'), undefined);
  const piece = withLimit(sample, 180);
  assert.equal(roundTrip(piece).limit, 180);
  assert.equal('limit' in withLimit(piece, null), false);
  assert.throws(() => parseBackup({ ...sample, limit: 2.5 }));
});

test('a pause can sit before the first word of a line, but stress cannot', () => {
  const piece = toggleCue(sample, 3, -1, 'beat');
  assert.deepEqual(roundTrip(piece).marks.at(-1), { line: 3, word: -1, kind: 'beat' });
  assert.throws(() => parseBackup({ ...sample, marks: [{ line: 0, word: -1, kind: 'stress' }] }));
  assert.throws(() => parseBackup({ ...sample, marks: [{ line: 2, word: -1, kind: 'beat' }] }), 'a blank line has no start');
  assert.throws(() => parseBackup({ ...sample, marks: [{ line: 0, word: -2, kind: 'beat' }] }));
});

test('stress can cover part of a word, and editing keeps it only if the word is unchanged', () => {
  const piece = setStressPart(sample, 1, 4, [0, 4]); // "wait" of "waiting."
  assert.deepEqual(roundTrip(piece).marks.find(m => m.kind === 'stress'), { line: 1, word: 4, kind: 'stress', part: [0, 4] });
  assert.equal('part' in setStressPart(piece, 1, 4, null).marks.find(m => m.kind === 'stress'), false);
  assert.throws(() => parseBackup({ ...sample, marks: [{ line: 1, word: 4, kind: 'stress', part: [3, 99] }] }));
  assert.throws(() => parseBackup({ ...sample, marks: [{ line: 1, word: 4, kind: 'hold', part: [0, 2] }] }));
  const kept = revise(piece, 'x', piece.text.replace('long after', 'so long after')).piece;
  assert.deepEqual(kept.marks.find(m => m.kind === 'stress').part, [0, 4]);
  const respelled = revise(piece, 'x', piece.text.replace('waiting.', 'waiting,')).piece;
  const stress = respelled.marks.find(m => m.kind === 'stress');
  assert.ok(stress && !('part' in stress), 'whole-word stress stays when the spelling changes');
});

test('line-start marks follow their line through edits', () => {
  const piece = toggleCue(sample, 3, -1, 'breath');
  const out = revise(piece, 'x', 'Opening\n' + piece.text.replace('In the morning,', 'In the early morning,')).piece;
  assert.ok(out.marks.some(m => m.line === 4 && m.word === -1 && m.kind === 'breath'));
});

test('typed marks become real marks and leave the words clean', () => {
  const { text, marks } = extractTypedMarks("/ I kept the *porch* light on ’\nlong af*ter* I stopped _waiting_. //\n\n    indented, kept /");
  assert.equal(text, 'I kept the porch light on\nlong after I stopped waiting.\n\n    indented, kept');
  assert.deepEqual(marks, [
    { line: 0, word: -1, kind: 'beat' },
    { line: 0, word: 3, kind: 'stress' },
    { line: 0, word: 5, kind: 'breath' },
    { line: 1, word: 1, kind: 'stress', part: [2, 5] },
    { line: 1, word: 4, kind: 'stress' },
    { line: 1, word: 4, kind: 'hold' },
    { line: 3, word: 1, kind: 'beat' }
  ]);
  assert.doesNotThrow(() => parseBackup({ ...sample, text, marks }));
  assert.deepEqual(extractTypedMarks('no marks here, just words').marks, []);
  assert.deepEqual(extractTypedMarks("don't stop / at x*y").marks, [{ line: 0, word: 1, kind: 'beat' }]);
});

test('typed marks replace a mark of the same kind at the same place', () => {
  const merged = mergeMarks(sample.marks, [{ line: 0, word: 5, kind: 'inhale' }, { line: 1, word: 4, kind: 'beat' }]);
  assert.equal(merged.filter(m => m.line === 0 && m.word === 5).length, 1);
  assert.equal(merged.find(m => m.line === 0 && m.word === 5).kind, 'inhale');
  assert.equal(merged.filter(m => m.line === 1 && m.word === 4).length, 3);
});

test('deliveries keep separate marks for the same words', () => {
  let piece = addDelivery(sample, 'Slow', false);
  assert.deepEqual(deliveryNames(piece), ['First reading', 'Slow']);
  assert.equal(currentDelivery(piece), 1);
  assert.deepEqual(piece.marks, []);
  piece = toggleCue(piece, 0, 1, 'stress');
  piece = openDelivery(piece, 0);
  assert.deepEqual(piece.marks, sample.marks);
  piece = openDelivery(piece, 1);
  assert.deepEqual(piece.marks, [{ line: 0, word: 1, kind: 'stress' }]);
  assert.deepEqual(roundTrip(piece), piece);
  assert.throws(() => addDelivery(piece, 'slow'), 'names are unique, ignoring case');
  piece = renameDelivery(piece, 'Slow and low');
  assert.deepEqual(deliveryNames(piece), ['First reading', 'Slow and low']);
  // Editing the words updates every delivery.
  const edited = revise(piece, 'x', 'Opening\n' + piece.text).piece;
  assert.equal(edited.deliveries[0].marks[0].line, sample.marks[0].line + 1);
  assert.equal(edited.marks[0].line, 1);
  const single = removeDelivery(edited);
  assert.equal('deliveries' in single, false);
  assert.equal(single.marks.length, sample.marks.length);
});

test('setlists hold an ordered run of pieces and rehearse as one', () => {
  let book = addPiece(initialLibrary(), 'two', { version: 1, title: 'Two', text: 'one two\n\nthree', marks: [{ line: 2, word: 0, kind: 'hold' }] });
  book = saveSet(book, 'set-a', ' Friday ', ['two', 'first-piece', 'missing', 'two']);
  assert.deepEqual(book.sets, [{ id: 'set-a', name: 'Friday', pieceIds: ['two', 'first-piece'] }]);
  assert.deepEqual(parseLibrary(JSON.parse(JSON.stringify(book))), book);
  const run = composeSet(book, 'set-a');
  assert.equal(run.piece.text, 'one two\n\nthree\n\n' + sample.text);
  assert.deepEqual([...run.headings], [[0, 'Two'], [4, 'The porch light']]);
  assert.ok(run.piece.marks.some(m => m.line === 2 && m.kind === 'hold'));
  assert.ok(run.piece.marks.some(m => m.line === 4 && m.kind === 'breath'));
  assert.equal(setSeconds(book, 'set-a', 120), estimateSeconds(sample, 120) + estimateSeconds(book.pieces[1].piece, 120));
  assert.deepEqual(removePiece(book, 'two').sets[0].pieceIds, ['first-piece']);
  assert.equal(removeSet(book, 'set-a').sets.length, 0);
  assert.throws(() => parseLibrary({ ...book, sets: [{ id: 'x', name: 'X', pieceIds: ['nope'] }] }));
});

test('share codes round-trip a piece and reject anything else', async () => {
  const piece = withLimit(addDelivery(setStressPart(sample, 1, 4, [0, 4]), 'Slow'), 180);
  const code = await encodePiece(piece);
  assert.match(code, /^1\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(await decodePiece(code), parseBackup(piece));
  assert.deepEqual(shareCodeFrom('#piece=' + code), { type: 'piece', code });
  assert.equal(shareCodeFrom('#other'), null);
  await assert.rejects(decodePiece('1.not*base64'));
  await assert.rejects(decodePiece('2.' + code.slice(2)));
  await assert.rejects(decodePiece(code.slice(0, 20)));
});
