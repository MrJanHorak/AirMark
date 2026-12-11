import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WPM, clampWpm, nextScroll, scrollRate } from '../prompter.mjs';
import { estimateSeconds, formatDuration, sample } from '../model.mjs';

test('words per minute uses sensible bounds and steps, and missing values use the default', () => {
  assert.equal(clampWpm(null), DEFAULT_WPM);
  assert.equal(clampWpm(''), DEFAULT_WPM);
  assert.equal(clampWpm('not a speed'), DEFAULT_WPM);
  assert.equal(clampWpm('-2'), 60);
  assert.equal(clampWpm('400'), 220);
  assert.equal(clampWpm(143), 145);
});
test('scroll rate follows pace and the height of a word on screen', () => {
  assert.equal(scrollRate(120, 30), 60);
  assert.ok(scrollRate(180, 30) > scrollRate(120, 30));
  assert.ok(scrollRate(120, 60) > scrollRate(120, 30));
});
test('equal elapsed time gives equal distance for ordinary frames', () => {
  const regular = nextScroll(nextScroll(0, 16, 50, 200), 16, 50, 200);
  assert.ok(Math.abs(regular - nextScroll(0, 32, 50, 200)) < 0.0001);
});
test('prompter does not jump after a stalled frame or scroll past the poem', () => {
  assert.equal(nextScroll(0, 900, 40, 1_000), nextScroll(0, 80, 40, 1_000));
  assert.equal(nextScroll(99.9, 25, 100, 100), 100);
  assert.equal(nextScroll(10, 25, 100, 0), 0);
});
test('run time counts words at pace plus marked silences', () => {
  // 18 words at 120 wpm = 9 s; breath .4 + hold 1.5 + beat .5 = 2.4 s
  assert.equal(estimateSeconds(sample, 120), 11);
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(9), '0:09');
});
