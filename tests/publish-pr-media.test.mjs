import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repoFromRemoteUrl, buildMarkdown, publish } from '../skills/before-after-proof/scripts/publish-pr-media.mjs';

test('owner/name from https and ssh remotes', () => {
  assert.equal(repoFromRemoteUrl('https://github.com/acme/app.git'), 'acme/app');
  assert.equal(repoFromRemoteUrl('git@github.com:acme/app.git\n'), 'acme/app');
  assert.equal(repoFromRemoteUrl('https://gitlab.com/acme/app'), null);
});

test('images embed, videos link, both with ?raw=true', () => {
  const md = buildMarkdown({ repo: 'acme/app', branch: 'pr-media', pr: 7, files: ['/p/x.gif', '/p/x.mp4'] });
  assert.match(md, /^!\[x\.gif\]\(https:\/\/github\.com\/acme\/app\/blob\/pr-media\/pr-7\/x\.gif\?raw=true\)/);
  assert.match(md, /Full-quality video: \[x\.mp4\]\(.*\/pr-7\/x\.mp4\?raw=true\)/);
});

const sh = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'ppm-test-'));
  const remote = join(root, 'remote.git'); const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.invalid']]) sh(repo, 'config', k, v);
  writeFileSync(join(repo, 'app.js'), 'x');
  sh(repo, 'add', '.'); sh(repo, 'commit', '-qm', 'init');
  sh(repo, 'remote', 'add', 'origin', remote); sh(repo, 'push', '-q', 'origin', 'main');
  writeFileSync(join(root, 'a.gif'), 'GIF'); writeFileSync(join(root, 'a.mp4'), 'MP4');
  return { root, remote, repo };
}

test('creates the media branch with only media, and leaves the checkout untouched', () => {
  const { root, remote, repo } = fixture();
  const r = publish({ cwd: repo, pr: 5, files: [join(root, 'a.gif'), join(root, 'a.mp4')], repo: 'acme/app' });
  assert.equal(r.pushed, true);
  assert.deepEqual(sh(remote, 'ls-tree', '-r', '--name-only', 'pr-media').split('\n'), ['pr-5/a.gif', 'pr-5/a.mp4']);
  assert.equal(sh(repo, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main');
  assert.equal(sh(repo, 'status', '--porcelain'), '');
  assert.equal(sh(repo, 'worktree', 'list').split('\n').length, 1, 'temporary worktree removed');
});

test('appends to an existing media branch without dropping earlier PRs', () => {
  const { root, remote, repo } = fixture();
  publish({ cwd: repo, pr: 1, files: [join(root, 'a.gif')], repo: 'acme/app' });
  publish({ cwd: repo, pr: 2, files: [join(root, 'a.mp4')], repo: 'acme/app' });
  assert.deepEqual(sh(remote, 'ls-tree', '-r', '--name-only', 'pr-media').split('\n'), ['pr-1/a.gif', 'pr-2/a.mp4']);
});

test('dry run pushes nothing', () => {
  const { root, remote, repo } = fixture();
  const r = publish({ cwd: repo, pr: 9, files: [join(root, 'a.gif')], repo: 'acme/app', dryRun: true });
  assert.equal(r.pushed, false);
  assert.throws(() => sh(remote, 'rev-parse', 'pr-media'));
});

test('refuses to push to a branch that is not a media branch (main, master, the default branch)', () => {
  const { root, remote, repo } = fixture();
  for (const branch of ['main', 'master', 'refs/heads/main']) {
    assert.throws(() => publish({ cwd: repo, pr: 1, files: [join(root, 'a.gif')], repo: 'acme/app', branch }), /media branch/);
  }
  assert.equal(sh(remote, 'rev-list', '--count', 'main'), '1', 'main untouched');
});

test('fails before pushing when the GitHub repo cannot be worked out', () => {
  const { root, remote, repo } = fixture();
  assert.throws(() => publish({ cwd: repo, pr: 1, files: [join(root, 'a.gif')] }), /--repo owner\/name/);
  assert.throws(() => sh(remote, 'rev-parse', 'pr-media'), 'nothing pushed');
});

test('a fetch failure is an error, not "the media branch does not exist"', () => {
  const { root, repo } = fixture();
  sh(repo, 'remote', 'set-url', 'origin', join(root, 'missing.git'));
  assert.throws(() => publish({ cwd: repo, pr: 1, files: [join(root, 'a.gif')], repo: 'acme/app' }), /could not reach/);
});
