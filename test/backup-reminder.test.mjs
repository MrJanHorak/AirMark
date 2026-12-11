import test from 'node:test';
import assert from 'node:assert/strict';
import { backupDue, noteChange, noteExport, readBackupState } from '../library.mjs';

const day = 86_400_000;
const t0 = Date.UTC(2026, 0, 1);
test('no reminder before anything changes or within the first week', () => {
  const blank = readBackupState(null);
  assert.equal(backupDue(blank, t0 + 30 * day), null);
  assert.equal(backupDue(noteChange(blank, t0), t0 + 6 * day), null);
});
test('a week of unexported edits asks for a backup, counted from the first edit', () => {
  let state = noteChange(readBackupState(null), t0);
  state = noteChange(state, t0 + 5 * day);
  assert.equal(backupDue(state, t0 + 8 * day), 8);
});
test('exporting clears the reminder until edits are a week old again', () => {
  let state = noteExport(noteChange(readBackupState(null), t0), t0 + 8 * day);
  assert.equal(backupDue(state, t0 + 20 * day), null);
  state = noteChange(state, t0 + 10 * day);
  assert.equal(backupDue(state, t0 + 14 * day), null);
  assert.equal(backupDue(state, t0 + 15 * day), 7);
});
test('damaged stored state reads as empty', () => {
  assert.deepEqual(readBackupState('{not json'), { firstChange: null, lastChange: null, lastExport: null });
  assert.deepEqual(readBackupState('{"lastChange": -4, "lastExport": "x"}'), { firstChange: null, lastChange: null, lastExport: null });
});
