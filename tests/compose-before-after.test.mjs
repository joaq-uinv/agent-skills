import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sideBySideArgs, gifArgs, dockerWrap, parseDecodedDuration } from '../skills/before-after-proof/scripts/compose-before-after.mjs';

test('both inputs are padded so the shorter clip holds its last frame', () => {
  const a = sideBySideArgs({ before: 'b.webm', after: 'a.webm', mp4: 'o.mp4', duration: 12.4 });
  const fc = a[a.indexOf('-filter_complex') + 1];
  assert.equal(fc.match(/tpad=stop_mode=clone/g).length, 2);
  assert.match(fc, /hstack=inputs=2/);
  assert.equal(a[a.indexOf('-t') + 1], '12.4');
});

test('GIF uses a palette and the size caps', () => {
  const vf = gifArgs({ mp4: 'o.mp4', gif: 'o.gif' })[4];
  assert.match(vf, /^fps=6,scale=1200:/);
  assert.match(vf, /palettegen/);
});

test('docker fallback sets --entrypoint ffmpeg (the image init fails under --user)', () => {
  const d = dockerWrap(['-version'], ['/x', '/x', '/y'], '1000:1000');
  assert.deepEqual(d.slice(d.indexOf('--entrypoint'), d.indexOf('--entrypoint') + 2), ['--entrypoint', 'ffmpeg']);
  assert.equal(d.filter((v) => v === '-v').length, 2, 'duplicate dirs are mounted once');
});

test('duration comes from the last time= of a decode (webm has no header duration)', () => {
  assert.equal(parseDecodedDuration('frame=1 time=00:00:01.00 ...\rframe=99 time=00:01:02.50 bitrate'), 62.5);
  assert.equal(parseDecodedDuration('no progress'), null);
});

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const has = (cmd, args) => spawnSync(cmd, args, { stdio: 'ignore' }).status === 0;
// Docker fallback only on Linux: Windows and macOS CI runners cannot run the Linux image.
const canRun = has('ffmpeg', ['-version']) || (process.platform === 'linux' && has('docker', ['version']));

test('end to end: two clips of different size and length become an mp4 + gif owned by the caller', { skip: !canRun && 'needs ffmpeg or docker' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'compose-e2e-'));
  const native = has('ffmpeg', ['-version']);
  const uid = process.getuid ? ['--user', `${process.getuid()}:${process.getgid()}`] : [];
  const ff = (args) => (native ? execFileSync('ffmpeg', args, { stdio: 'ignore' })
    : execFileSync('docker', ['run', '--rm', ...uid, '-v', `${dir}:${dir}`, '--entrypoint', 'ffmpeg', 'linuxserver/ffmpeg:latest', ...args], { stdio: 'ignore' }));
  ff(['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10:duration=1', '-c:v', 'libvpx', join(dir, 'b.webm')]);
  ff(['-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=10:duration=2', '-c:v', 'libvpx', join(dir, 'a.webm')]);
  const script = fileURLToPath(new URL('../skills/before-after-proof/scripts/compose-before-after.mjs', import.meta.url));
  execFileSync(process.execPath, [script, '--before', join(dir, 'b.webm'), '--after', join(dir, 'a.webm'), '--out', join(dir, 'out')], { stdio: 'ignore' });
  for (const f of ['before-after.mp4', 'before-after.gif']) {
    const p = join(dir, 'out', f);
    assert.ok(existsSync(p) && statSync(p).size > 0, `${f} written`);
    if (process.getuid) assert.equal(statSync(p).uid, process.getuid(), `${f} owned by the caller, not root`);
  }
  if (process.getuid) assert.equal(statSync(join(dir, 'out')).uid, process.getuid(), 'out dir owned by the caller');
});

test('docker fallback on Windows mounts host dirs at Linux paths and rewrites the arguments', () => {
  const d = dockerWrap(['-i', 'C:\\proof\\b.webm', 'C:\\proof\\out\\o.mp4'], ['C:\\proof\\out', 'C:\\proof'], null, 'win32');
  const mounts = d.filter((_, i) => d[i - 1] === '-v');
  assert.ok(mounts.every((m) => /^[A-Z]:\\.*:\/w\d+$/.test(m)), `Linux-side mount paths: ${mounts}`);
  const after = d.slice(d.indexOf('linuxserver/ffmpeg:latest') + 1);
  assert.ok(after.every((a) => !a.includes('\\') && !/^[A-Z]:/.test(a)), `no Windows paths reach ffmpeg: ${after}`);
  assert.ok(after.includes('/w1/b.webm') && after.includes('/w0/o.mp4'), `paths mapped to the most specific mount: ${after}`);
  assert.equal(d[d.indexOf('-w') + 1], '/w0');
});
