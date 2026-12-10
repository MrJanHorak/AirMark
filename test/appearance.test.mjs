import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAppearance, resolveAppearance } from '../appearance.mjs';

test('system appearance follows light and dark preferences', () => {
  assert.equal(resolveAppearance('system', false), 'light');
  assert.equal(resolveAppearance('system', true), 'dark');
});

test('explicit appearance overrides system and invalid storage falls back', () => {
  assert.equal(resolveAppearance('dark', false), 'dark');
  assert.equal(resolveAppearance('light', true), 'light');
  assert.equal(normalizeAppearance(null), 'system');
  assert.equal(normalizeAppearance('sepia'), 'system');
});
