import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildCodexArgs, buildPrompt, isGrounded, parseVerdict, quoteForCmd } from '../skills/adversarial-review/scripts/codex-review.mjs';

const script = new URL('../skills/adversarial-review/scripts/codex-review.mjs', import.meta.url).pathname
  .replace(/^\/([A-Za-z]:)/, '$1');

test('uses codex exec in a read-only sandbox, never the review subcommand, prompt not in argv', () => {
  const args = buildCodexArgs({ root: '/repo', schema: 's.json', last: 'o.json' });
  assert.equal(args[0], 'exec');
  assert.ok(!args.includes('review'));
  assert.deepEqual(args.slice(1, 5), ['-s', 'read-only', '-C', '/repo']);
  assert.deepEqual(args.slice(5), ['--output-schema', 's.json', '-o', 'o.json']);
});

test('on Windows cmd, arguments with spaces are quoted', () => {
  assert.deepEqual(quoteForCmd(['-C', 'C:\\My Repo', 'x']), ['-C', '"C:\\My Repo"', 'x']);
});

test('the prompt names the scope and does not inline the diff', () => {
  const p = buildPrompt({ base: 'origin/main', focus: 'auth' });
  assert.match(p, /git diff origin\/main\.\.\.HEAD/);
  assert.match(p, /auth/);
  assert.ok(p.length < 4000);
});

test('a run that never executed a command is an unread review', () => {
  assert.equal(isGrounded('thinking\ncodex\nLooks fine.\n'), false);
  assert.equal(isGrounded('exec\ngit diff origin/main...HEAD in /repo succeeded\n'), true);
});

test('the verdict comes only from the final message', () => {
  assert.equal(parseVerdict('{"verdict":"approve","findings":[]}').verdict, 'approve');
  assert.equal(parseVerdict('{"verdict":"needs-attention","findings":[{"title":"x"}]}').findings.length, 1);
  assert.equal(parseVerdict('not json'), null);
  assert.equal(parseVerdict('{"verdict":"maybe"}'), null);
});

function fakeCodex(body) {
  const dir = mkdtempSync(join(tmpdir(), 'fake-codex-'));
  const bin = join(dir, 'fake-codex.cjs');
  // The fake writes the -o file the way codex does, and prints a log.
  writeFileSync(bin, `const a=process.argv.slice(2);const o=a[a.indexOf('-o')+1];${body}`);
  chmodSync(bin, 0o755);
  return { dir, bin };
}

// A repo whose HEAD is one commit ahead of the tag `base` (or level with it when empty).
function repo({ empty = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'review-repo-'));
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: dir });
  git('init', '-q'); writeFileSync(join(dir, 'a.txt'), 'a\n'); git('add', '.'); git('commit', '-qm', 'a'); git('tag', 'base');
  if (!empty) { writeFileSync(join(dir, 'a.txt'), 'b\n'); git('commit', '-qam', 'b'); }
  return dir;
}

function run(fake, { cwd = repo(), base = 'base' } = {}) {
  return spawnSync(process.execPath, [script, '--base', base, '--out', join(fake.dir, 'out')],
    { cwd, encoding: 'utf8', env: { ...process.env, CODEX_BIN: fake.bin } });
}

test('exit 0 on a grounded approve; the prompt arrives on stdin', () => {
  const f = fakeCodex(`const p=require('fs').readFileSync(0,'utf8');if(!/git diff base\\.\\.\\.HEAD/.test(p))process.exit(9);console.log('exec');console.log('git diff HEAD...HEAD succeeded');require('fs').writeFileSync(o,'{"verdict":"approve","findings":[]}');`);
  const r = run(f);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(readFileSync(join(f.dir, 'out', 'codex.log'), 'utf8'), /exec/);
});

test('exit 1 on needs-attention, findings printed', () => {
  const f = fakeCodex(`console.log('exec');require('fs').writeFileSync(o,'{"verdict":"needs-attention","findings":[{"title":"SQL injection","file":"a.js","line":3,"severity":"high","scenario":"x"}]}');`);
  const r = run(f);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /SQL injection/);
});

test('exit 2 when codex approves without running anything (early false approve)', () => {
  const f = fakeCodex(`console.log('Looks good');require('fs').writeFileSync(o,'{"verdict":"approve","findings":[]}');`);
  assert.equal(run(f).status, 2);
});

test('exit 2 when codex fails or writes no verdict', () => {
  assert.equal(run(fakeCodex(`console.log('exec');process.exit(3);`)).status, 2);
  assert.equal(run(fakeCodex(`console.log('exec');`)).status, 2);
});

test('exit 2 without calling codex when there is nothing to review (empty diff or bad base)', () => {
  const f = fakeCodex(`console.log('exec');require('fs').writeFileSync(o,'{"verdict":"approve","findings":[]}');`);
  const empty = run(f, { cwd: repo({ empty: true }) });
  assert.equal(empty.status, 2);
  assert.match(empty.stdout, /nothing to review/);
  assert.equal(run(f, { base: 'no-such-ref' }).status, 2);
});

test('a verdict left over from an earlier round is never reused', () => {
  const f = fakeCodex(`console.log('exec');`);
  mkdirSync(join(f.dir, 'out'), { recursive: true });
  writeFileSync(join(f.dir, 'out', 'last-message.json'), '{"verdict":"approve","findings":[]}');
  assert.equal(run(f).status, 2);
});

test('on Windows cmd, shell metacharacters are quoted too', () => {
  assert.deepEqual(quoteForCmd(['C:\\a&b', 'x^y', 'plain']), ['"C:\\a&b"', '"x^y"', 'plain']);
});

test('the review output dir ignores itself, so git add -A never commits the logs', () => {
  const f = fakeCodex(`console.log('exec');require('fs').writeFileSync(o,'{"verdict":"approve","findings":[]}');`);
  run(f);
  assert.equal(readFileSync(join(f.dir, 'out', '.gitignore'), 'utf8').trim(), '*');
});

test('an approve that still lists findings prints them for triage', () => {
  const f = fakeCodex(`console.log('exec');require('fs').writeFileSync(o,'{"verdict":"approve","findings":[{"title":"minor nit","file":"a","line":1,"severity":"low","scenario":"s"}]}');`);
  const r = run(f);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /minor nit/);
  assert.match(r.stdout, /triage/i);
});

test('a codex that hangs (e.g. on a login prompt) is a tool failure, not a hung agent', () => {
  const f = fakeCodex(`setTimeout(()=>{},60000);`);
  const r = spawnSync(process.execPath, [script, '--base', 'base', '--out', join(f.dir, 'out')],
    { cwd: repo(), encoding: 'utf8', env: { ...process.env, CODEX_BIN: f.bin, CODEX_TIMEOUT_MS: '500' } });
  assert.equal(r.status, 2);
  assert.match(r.stdout, /timed out/);
});
