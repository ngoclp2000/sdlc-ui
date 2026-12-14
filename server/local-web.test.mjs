import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localWeb } from './local-web.mjs';
import { defaultClaudeSource } from './source.mjs';

async function setup(t, demoOnly = false) {
  const root = await mkdtemp(join(tmpdir(), 'orbit-web-'));
  const profile = join(root, 'profile');
  const fallback = defaultClaudeSource(join(root, 'default'));
  const restart = () => localWeb({ profile, demoOnly, fallback });
  let handler = restart();
  const server = createServer((req, res) => handler(req, res, () => res.end()));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const post = (path, input, headers) => fetch(origin + '/api/' + path, { method:'POST',
    headers: { origin, 'content-type':'application/json', 'x-orbit-local':'1', ...headers },
    body:JSON.stringify(input) });
  const get = async (path = 'sessions') => (await fetch(origin + '/api/' + path)).json();
  return { root, profile, fallback, get, post, restart: () => { handler = restart(); } };
}

test('local web source switches transcripts and skills immediately, survives restart, and resets to the environment', async (t) => {
  const { root, get, post, restart, fallback } = await setup(t);
  const config = join(root, 'New Config');
  const folder = join(config, 'projects');
  const project = join(folder, '-new');
  await mkdir(project, { recursive:true });
  await mkdir(join(config, 'skills','review'), { recursive:true });
  await writeFile(join(config, 'skills','review','SKILL.md'), '# Review');
  await writeFile(join(project,'00000000-0000-4000-8000-000000000023.jsonl'), JSON.stringify({
    type:'user', timestamp:new Date().toISOString(), message:{ content:'Selected session' },
  }) + '\n');
  assert.equal((await get()).localWeb, true);
  assert.equal((await post('source', { action:'apply', folder })).status, 200);
  assert.equal((await get()).sessions[0].title, 'Selected session');
  assert.ok((await get('catalog')).skills.some((row) => row.name === 'review'));
  assert.equal((await post('source', { action:'apply', folder:join(root,'missing') })).status, 400);
  restart();
  assert.equal((await get()).source.configDir, config);
  assert.equal((await post('source', { action:'reset' })).status, 200);
  restart();
  assert.deepEqual((await get()).source, fallback);
  assert.deepEqual((await get()).sessions, []);
});

test('web local controls require same-origin JSON and reject foreign requests and oversized input', async (t) => {
  const { get, post, fallback } = await setup(t);
  for (const headers of [{ origin:'https://example.org' }, { origin:'' }, { 'sec-fetch-site':'cross-site' },
    { 'x-orbit-local':'' }, { 'content-type':'text/plain' }]) {
    assert.equal((await post('source', { action:'reset' }, headers)).status, 403);
    assert.equal((await post('checkout', { action:'scan' }, headers)).status, 403);
  }
  assert.equal((await post('source', { action:'apply', folder:'a'.repeat(33000) })).status, 400);
  assert.deepEqual((await get()).source, fallback);
});

test('preview never opens a local profile or checkout', async (t) => {
  const { get, post, profile } = await setup(t, true);
  assert.deepEqual(await get(), { sessions: [], demoOnly:true });
  assert.equal((await post('source', { action:'reset' })).status, 405);
  assert.equal((await post('checkout', { action:'scan' })).status, 405);
  await assert.rejects(readFile(join(profile, 'claude-source.json')), { code:'ENOENT' });
});

test('web reader scopes data and reports to the selected release and offers no execution actions', async (t) => {
  const { root, post } = await setup(t);
  const project = { root };
  const item = 'QLTruyenThong/RC5/1301382';
  const path = '.specify/specs/' + item + '/spec.md';
  const report = '.specify/specs/' + item + '/report/1/results.json';
  for (const release of ['RC4','RC5']) {
    await mkdir(join(root, '.specify/specs/QLTruyenThong',release,'1301382/report/1'), { recursive:true });
  }
  await writeFile(join(root,path), '# Review RC5');
  await writeFile(join(root,report), JSON.stringify({ suites:[{ specs:[{ title:'TC01',tests:[{ status:'expected',results:[] }] }] }] }));
  const request = (action, fields) => post('checkout', { project, item, action, ...fields });
  const result = await (await request('scan')).json();
  assert.equal(result.items.length, 2);
  assert.equal((await (await request('list')).json()).title, 'Review RC5');
  assert.equal((await (await request('read', { path })).json()).text, '# Review RC5');
  assert.equal((await request('testReport', { path:report })).status, 200);
  assert.equal((await request('read', { item:item.replace('RC5','RC4'), path })).status, 400);
  assert.equal((await request('read', { path:'../../other.json' })).status, 400);
  for (const action of ['run','schedule','openFolder','save','configure','openTestTrace']) {
    assert.equal((await request(action)).status, 400);
  }
});
