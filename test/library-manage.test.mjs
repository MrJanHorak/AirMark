import test from 'node:test';
import assert from 'node:assert/strict';
import { activePiece, addPiece, initialLibrary, movePiece, parseLibrary, removePiece } from '../library.mjs';
import { sample } from '../model.mjs';

const three = () => {
  let book = initialLibrary();
  book = addPiece(book, 'two', { ...sample, title: 'Two', marks: [] });
  return addPiece(book, 'three', { ...sample, title: 'Three', marks: [] });
};
test('removing the open piece opens its neighbour and leaves a valid library', () => {
  let book = removePiece(three(), 'three');
  assert.equal(book.activeId, 'two');
  assert.deepEqual(book.pieces.map(p => p.id), ['first-piece', 'two']);
  book = removePiece(book, 'first-piece');
  assert.equal(book.activeId, 'two');
  assert.deepEqual(parseLibrary(JSON.parse(JSON.stringify(book))), book);
  assert.equal(removePiece(book, 'missing'), book);
});
test('removing the last piece leaves one blank, valid piece', () => {
  const book = removePiece(initialLibrary(), 'first-piece');
  assert.equal(book.pieces.length, 1);
  assert.equal(activePiece(book).marks.length, 0);
  assert.notEqual(book.activeId, 'first-piece');
  assert.deepEqual(parseLibrary(JSON.parse(JSON.stringify(book))), book);
});
test('pieces move one place at a time and stop at either end', () => {
  const book = three();
  assert.deepEqual(movePiece(book, 'three', -1).pieces.map(p => p.id), ['first-piece', 'three', 'two']);
  assert.equal(movePiece(book, 'first-piece', -1), book);
  assert.equal(movePiece(book, 'three', 1), book);
  assert.equal(movePiece(book, 'three', -1).activeId, 'three');
});
