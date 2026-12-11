import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const worker = readFileSync(root + 'sw.js', 'utf8');
const listed = [...worker.matchAll(/'\.\/([^']*)'/g)].map(match => match[1]).filter(Boolean);
const served = [
  'index.html', 'styles.css', 'mark.svg', 'manifest.webmanifest',
  ...readdirSync(root).filter(name => name.endsWith('.mjs')),
  ...readdirSync(root + 'fonts').filter(name => name.endsWith('.woff2')).map(name => 'fonts/' + name),
  ...readdirSync(root + 'icons').map(name => 'icons/' + name)
];

test('the offline cache lists every file the app serves', () => {
  for (const file of served) assert.ok(listed.includes(file), file + ' is missing from sw.js; add it and bump VERSION');
});
test('every file in the offline cache exists', () => {
  for (const file of listed) assert.ok(existsSync(root + file), file + ' is listed in sw.js but does not exist');
});
test('every script the page imports is a served module', () => {
  const modules = readdirSync(root).filter(name => name.endsWith('.mjs'));
  for (const name of modules) {
    for (const [, path] of readFileSync(root + name, 'utf8').matchAll(/from '\.\/([^']+)'/g))
      assert.ok(modules.includes(path), name + ' imports ' + path + ', which is not in the app folder');
  }
});
