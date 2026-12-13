import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseNotes, selectNotes } from './release-notes.js';

const file = (name) => new URL('../' + name, import.meta.url);
const markdown = readFileSync(file('CHANGELOG.md'), 'utf8');
const notes = parseNotes(markdown);
const current = JSON.parse(readFileSync(file('package.json'), 'utf8')).version;

test('Release Notes cover each historical version through the current build in descending order', () => {
  const versions = notes.map((row) => row.version);
  assert.equal(versions[0], current);
  assert.equal(new Set(versions).size, versions.length);
  assert.deepEqual(versions, [...versions].sort((a,b) => b.localeCompare(a, 'en', { numeric:true })));
  const history = [1, 5, 6, 1, 2, 1, 1, 9, ...Array(12).fill(1)].flatMap((n, i) =>
    Array.from({ length:n }, (_, patch) => '0.' + (i+1) + '.' + patch));
  assert.deepEqual(versions.slice(-history.length).reverse(), history);
  for (const [i, row] of notes.entries()) {
    assert.equal(new Date(row.date).toISOString().slice(0,10), row.date);
    if (i) assert.ok(row.date <= notes[i-1].date);
    assert.ok(row.changes.length);
  }
  assert.equal(notes.at(-1).source, 'Commit');
  assert.equal(notes.find((row) => row.version === '0.5.1').source, 'Tag');
  assert.equal(notes[0].source, 'GitHub Release');
});

test('Release Notes support Vietnamese search, scoped type filters and exclusive version boundaries', () => {
  const matches = selectNotes(notes, { query: '  VAN phong   noi ', kind:'Sửa lỗi' });
  assert.ok(matches.some((row) => row.version === '0.5.1'));
  assert.ok(matches.every((row) => row.changes.every((item) => item.kind === 'Sửa lỗi')));
  assert.equal(selectNotes(notes, { query:'v0.8.7 sqlite' })[0].version, '0.8.7');
  assert.ok(selectNotes(notes, { query:'khoi dong' }).some((row) => row.version === '0.3.5'));
  assert.deepEqual(selectNotes(notes, { since:'0.17.0' }).slice(-3).map((row) => row.version), ['0.20.0','0.19.0','0.18.0']);
  assert.deepEqual(selectNotes(notes, { since:current }), []);
  assert.deepEqual(selectNotes(notes, { query:'nonexistent-abc' }), []);
});

test('Release Notes reject unexpected sources, mismatched links and incomplete entries', () => {
  const lf = markdown.replaceAll('\r\n', '\n');
  assert.deepEqual(parseNotes(lf), notes);
  assert.deepEqual(parseNotes(lf.replaceAll('\n', '\r\n')), notes);
  for (const invalid of [markdown.replace('github.com', 'example.com'), markdown.replace('/tag/v'+current, '/tag/v9.9.9'),
    markdown.replace('- **Mới**','- Unknown'), markdown.split('- **Mới**')[0], '']) {
    assert.throws(() => parseNotes(invalid));
  }
});

test('Desktop release publishes only the current note and links the history', () => {
  const generate = (tag) => execFileSync(process.execPath, [fileURLToPath(file('build/release-notes.mjs')), tag],
    { encoding:'utf8', stdio:'pipe' });
  const output = generate('v'+current);
  assert.ok(output.includes(notes[0].title));
  assert.ok(output.includes('/blob/v'+current+'/CHANGELOG.md'));
  assert.ok(output.includes('/compare/v'+notes[1].version+'...v'+current));
  assert.ok(!output.includes(notes[1].changes[0].text));
  assert.throws(() => generate('v9.9.9'), /must agree/);
});
