import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatLog, toAsciicast, summarize } from '../skills/before-after-proof/scripts/record-terminal.mjs';

const script = fileURLToPath(new URL('../skills/before-after-proof/scripts/record-terminal.mjs', import.meta.url));

test('log shows each command, its output and its exit code', () => {
  const log = formatLog([{ cmd: 'node cli.js ana@', stdout: 'OK\n', stderr: '', code: 0 }, { cmd: 'false', stdout: '', stderr: 'boom\n', code: 1 }]);
  assert.equal(log, '$ node cli.js ana@\nOK\n[exit 0]\n\n$ false\nboom\n[exit 1]\n');
});

test('asciicast v2: header line, then timed output events', () => {
  const lines = toAsciicast([{ cmd: 'echo hi', stdout: 'hi\n', stderr: '', code: 0, start: 0.5, end: 0.7 }], { width: 80, height: 24, timestamp: 1 }).trim().split('\n');
  const header = JSON.parse(lines[0]);
  assert.equal(header.version, 2);
  const events = lines.slice(1).map((l) => JSON.parse(l));
  assert.ok(events.every(([t, kind]) => typeof t === 'number' && kind === 'o'));
  assert.match(events.map((e) => e[2]).join(''), /\$ echo hi\r\nhi\r\n/);
});

test('CLI records real commands into <out>.log and <out>.cast without shell redirection, and exits 0 even when a command fails', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rec-'));
  writeFileSync(join(dir, 'cli.js'), "console.log(process.argv[2] === 'ana@' ? 'OK: registro válido' : 'x'); process.exit(process.argv[2] === 'bad' ? 3 : 0)");
  execFileSync(process.execPath, [script, '--out', join(dir, '.proof', 'before'), '--cwd', dir, '--', 'node cli.js ana@', 'node cli.js bad']);
  const log = readFileSync(join(dir, '.proof', 'before.log'), 'utf8');
  assert.match(log, /\$ node cli\.js ana@\nOK: registro válido\n\[exit 0\]/);
  assert.match(log, /\[exit 3\]/);
  assert.match(readFileSync(join(dir, '.proof', 'before.cast'), 'utf8'), /"version":2/);
});

test('output larger than 1 MB is recorded whole, with the real exit code', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rec-big-'));
  execFileSync(process.execPath, [script, '--out', join(dir, 'big'), '--cwd', dir, '--', `node -e "process.stdout.write('x'.repeat(2*1024*1024))"`]);
  const log = readFileSync(join(dir, 'big.log'), 'utf8');
  assert.ok(log.length > 2 * 1024 * 1024, `log has ${log.length} chars`);
  assert.match(log, /\[exit 0\]\n$/);
});

test('console summary is capped per step; the full output stays in the .log', () => {
  const s = summarize([{ cmd: 'big', stdout: 'line\n'.repeat(500), stderr: '', code: 0 }]);
  assert.ok(s.split('\n').length < 40, `summary has ${s.split('\n').length} lines`);
  assert.match(s, /\$ big/);
  assert.match(s, /\[exit 0\]/);
  assert.match(s, /480 more lines in the \.log/);
});
