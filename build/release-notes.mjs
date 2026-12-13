import { readFileSync } from 'node:fs';
import { parseNotes } from '../src/release-notes.js';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const tag = 'v' + JSON.parse(read('package.json')).version;
const [current, previous] = parseNotes(read('CHANGELOG.md'));
if ((process.argv[2] && process.argv[2] !== tag) || 'v' + current.version !== tag) {
  throw new Error('The tag, package.json and newest entry in CHANGELOG.md must agree.');
}
const repo = 'https://github.com/ngoclp2000/sdlc-ui';
console.log('## ' + current.title + '\n');
for (const { kind, text } of current.changes) console.log('- **' + kind + '** ' + text);
console.log('\n[Lịch sử tất cả phiên bản](' + repo + '/blob/' + tag + '/CHANGELOG.md)');
if (previous) console.log(' · [So sánh mã nguồn](' + repo + '/compare/v' + previous.version + '...' + tag + ')');
