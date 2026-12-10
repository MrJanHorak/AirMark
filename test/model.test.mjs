import test from 'node:test';
import assert from 'node:assert/strict';
import { hasWord, parseBackup, revise, sample, stanzaGroups, tokens, toggleCue } from '../model.mjs';
test('tokenizing retains line spacing and punctuation', () => {
  const line = '  Wait,\t what?  ';
  assert.equal(tokens(line).join(''), line);
  assert.deepEqual(tokens(line).filter(hasWord), ['Wait,','what?']);
});
test('stanzas retain indices through repeated blank lines', () => {
  assert.deepEqual(stanzaGroups('\n\nHere\n and there\n \n\t\nAgain\n'), [[2,3],[6]]);
});
test('a stress and two kinds of silence are independent', () => {
  let s = toggleCue(sample, 1, 4, 'beat');
  for (const kind of ['beat','stress','hold']) {
    assert.ok(s.marks.some(m => m.line === 1 && m.word === 4 && m.kind === kind));
  }
  s = toggleCue(s, 1, 4, 'hold');
  assert.equal(s.marks.filter(m => m.line === 1).length, 2);
  assert.equal(sample.marks.length, 4);
});
test('text edits keep moved unique lines but clear changed lines', () => {
  const { piece, removed } = revise(sample, 'Revised', 'Opening\r\n' + sample.text.replace('waiting.', 'hoping.'));
  assert.equal(removed, 2);
  assert.deepEqual(piece.marks.map(m => m.line), [1,4]);
  assert.ok(!piece.text.includes('\r'));
});
test('title-only edits keep even repeated cues; ambiguous repeat edits do not', () => {
  const repeated = {version:1,title:'Repeat',text:'Echo\nEcho',marks:[{line:1,word:0,kind:'hold'}]};
  assert.equal(revise(repeated, 'Echoes', repeated.text).piece.marks.length, 1);
  assert.equal(revise(repeated, 'Echoes', 'Echo\nNew line\nEcho').removed, 1);
});
test('backup round trips and rejects invalid pointers, kinds, and duplicates', () => {
  assert.deepEqual(parseBackup(JSON.parse(JSON.stringify(sample))), sample);
  for (const marks of [[...sample.marks,sample.marks[0]], [{line:500,word:0,kind:'hold'}],
    [{line:0,word:60,kind:'hold'}], [{line:0,word:0,kind:'constructor'}]]) {
    assert.throws(() => parseBackup({...sample,marks}));
  }
});
