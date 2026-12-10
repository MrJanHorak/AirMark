import test from 'node:test';
import assert from 'node:assert/strict';
import { activePiece, addPiece, initialLibrary, libraryKey, oldKey, openPiece, parseLibrary, readLibrary, replaceActive } from '../library.mjs';
import { sample } from '../model.mjs';
import { beatIndex, elapsedMs, formatElapsed, normalizeBpm } from '../pacing.mjs';

test('legacy single draft is preserved in the first library entry', () => {
  const prior = { ...sample, title: 'The saved one' };
  const storage = { getItem: key => key === oldKey ? JSON.stringify(prior) : null };
  const saved = readLibrary(storage);
  assert.equal(saved.migrated,true);
  assert.deepEqual(activePiece(saved.library),prior);
});
test('editing one score does not alter the other piece or its cues', () => {
  let book = addPiece(initialLibrary(), 'different-piece', { ...sample, title: 'Second', marks: [] });
  assert.equal(activePiece(book).title, 'Second');
  book = replaceActive(book, { ...activePiece(book), title: 'Changed' });
  assert.deepEqual(activePiece(openPiece(book,'first-piece')),sample);
  assert.equal(activePiece(openPiece(book,'different-piece')).title,'Changed');
  assert.equal(openPiece(book,'unknown'),book);
});
test('library restore checks unique IDs, active entry and each piece before use', () => {
  const good = initialLibrary();
  assert.deepEqual(parseLibrary(JSON.parse(JSON.stringify(good))),good);
  for (const bad of [{...good,activeId:'missing'},{...good,pieces:[good.pieces[0],good.pieces[0]]},
    {...good,pieces:[{...good.pieces[0],piece:{...sample,marks:[{line:5,word:0,kind:'beat'}]}}]}]) {
    assert.throws(() => parseLibrary(bad));
  }
  const storage = { getItem: key => key === libraryKey ? JSON.stringify(good) : '{invalid' };
  assert.deepEqual(readLibrary(storage), { library: good, migrated: false });
});
test('elapsed time can pause and resume and display an hour', () => {
  assert.equal(elapsedMs(9_000,null,2_000),2_000);
  assert.equal(elapsedMs(9_000,8_000,2_000),3_000);
  assert.equal(formatElapsed(3_600_000),'1:00:00');
  assert.equal(formatElapsed(62_999),'01:02');
});
test('the visual beat follows elapsed time across skipped frames', () => {
  assert.equal(beatIndex(0,120),0);
  assert.equal(beatIndex(1_499,120),2);
  assert.equal(beatIndex(2_000,120),0);
  assert.equal(beatIndex(12_501,120),1);
  assert.equal(normalizeBpm(10),40);
  assert.equal(normalizeBpm(900),160);
  assert.equal(normalizeBpm(''),72);
});
