import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SCROLL_SPEED, clampSpeed, nextScroll, scrollRate } from '../prompter.mjs';

test('scroll speed uses sensible bounds and missing values use the default', () => {
  assert.equal(clampSpeed(null), DEFAULT_SCROLL_SPEED);
  assert.equal(clampSpeed(''), DEFAULT_SCROLL_SPEED);
  assert.equal(clampSpeed('not a speed'), DEFAULT_SCROLL_SPEED);
  assert.equal(clampSpeed('-2'), 1);
  assert.equal(clampSpeed('12'), 10);
  assert.ok(scrollRate(7) > scrollRate(3));
});
test('equal elapsed time gives equal distance for ordinary frames', () => {
  const regular = nextScroll(nextScroll(0, 16, 5, 200), 16, 5, 200);
  assert.ok(Math.abs(regular - nextScroll(0, 32, 5, 200)) < 0.0001);
});
test('prompter does not jump after a stalled frame or scroll past the poem', () => {
  assert.equal(nextScroll(0, 900, 4, 1_000), nextScroll(0,80,4,1_000));
  assert.equal(nextScroll(99.9,25,10,100),100);
  assert.equal(nextScroll(10,25,10,0),0);
});
