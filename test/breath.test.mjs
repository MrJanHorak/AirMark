import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBackup, revise, sample, setCueNote, toggleCue } from '../model.mjs';
import { initialLibrary, parseLibrary } from '../library.mjs';

test('legacy generic breath marks are not silently reinterpreted', () => {
  assert.deepEqual(parseLibrary(initialLibrary(sample)).pieces[0].piece, sample);
});
test('refining a breath replaces only its type, preserving its note and other cues', () => {
  let score = setCueNote(sample, 0, 5, 'breath', 'barely audible');
  score = toggleCue(score, 0, 5, 'hold');
  score = toggleCue(score, 0, 5, 'inhale');
  score = toggleCue(score, 0, 5, 'exhale');
  score = toggleCue(score, 0, 5, 'sigh');
  assert.deepEqual(score.marks.filter(m => m.line === 0), [
    {line:0,word:5,kind:'hold'}, {line:0,word:5,kind:'sigh',note:'barely audible'}
  ]);
  assert.equal(toggleCue(score,0,5,'sigh').marks.filter(m=>m.line === 0).length,1);
});
test('note can be cleared; it survives backup and safe text moves', () => {
  const withNote = setCueNote(sample,0,5,'breath','  slow  ');
  assert.deepEqual(parseBackup(withNote), withNote);
  assert.equal(revise(withNote,'New','Opening\n'+sample.text).piece.marks[0].note,'slow');
  assert.equal(setCueNote(withNote,0,5,'breath',' ').marks[0].note,undefined);
  assert.equal(setCueNote(sample,0,1,'hold','No cue here').marks.length,sample.marks.length);
});
test('malformed or overlong notes and ambiguous breath combinations are rejected', () => {
  for (const note of [50,'x'.repeat(81),'two\nlines'])
    assert.throws(() => parseBackup({...sample,marks:[{...sample.marks[0], note}]}));
  assert.throws(() => parseBackup({...sample,marks:[...sample.marks,{line:0,word:5,kind:'sigh'}]}));
});
