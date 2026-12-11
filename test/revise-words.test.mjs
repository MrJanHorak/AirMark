import test from 'node:test';
import assert from 'node:assert/strict';
import { alignWords, parseBackup, revise } from '../model.mjs';

const piece = {
  version: 1, title: 'Edit',
  text: 'the river kept its own counsel\nand I kept mine\n\nlast line here',
  marks: [
    { line: 0, word: 1, kind: 'stress' },
    { line: 0, word: 5, kind: 'hold' },
    { line: 1, word: 3, kind: 'breath', note: 'slow' },
    { line: 3, word: 2, kind: 'beat' }
  ]
};
test('fixing one word keeps the other cues on that line', () => {
  const { piece: out, removed } = revise(piece, 'Edit', piece.text.replace('counsel', 'council'));
  assert.equal(removed, 1);
  assert.deepEqual(out.marks.filter(m => m.line === 0), [{ line: 0, word: 1, kind: 'stress' }]);
  assert.doesNotThrow(() => parseBackup(out));
});
test('an inserted word moves later cues with their words', () => {
  const { piece: out, removed } = revise(piece, 'Edit', piece.text.replace('and I kept', 'and I quietly kept'));
  assert.equal(removed, 0);
  assert.deepEqual(out.marks.find(m => m.kind === 'breath'), { line: 1, word: 4, kind: 'breath', note: 'slow' });
});
test('punctuation and case changes do not lose a cue', () => {
  const { removed } = revise(piece, 'Edit', piece.text.replace('and I kept mine', 'And I kept mine,'));
  assert.equal(removed, 0);
});
test('a rewritten line keeps nothing, even a shared common word', () => {
  const { piece: out } = revise(piece, 'Edit', piece.text.replace('the river kept its own counsel', 'nobody asked the water anything'));
  assert.equal(out.marks.filter(m => m.line === 0).length, 0);
  assert.equal(alignWords('the river kept its own counsel', 'nobody asked the water anything'), null);
});
test('changed lines are only paired when the count around them matches', () => {
  const text = piece.text.replace('the river kept its own counsel', 'the river kept its own council\nan extra line');
  const { piece: out } = revise(piece, 'Edit', text);
  assert.ok(out.marks.some(m => m.kind === 'breath' && m.line === 2));
  assert.equal(out.marks.filter(m => m.kind === 'stress').length, 0);
});
