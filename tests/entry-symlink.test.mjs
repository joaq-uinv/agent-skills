import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Skills are often installed as a symlink (npx skills add, ~/.claude/skills/<name> -> clone).
// A script reached through one must still run its CLI, not exit 0 having done nothing.
const skills = fileURLToPath(new URL('../skills', import.meta.url));
const link = join(mkdtempSync(join(tmpdir(), 'skills-link-')), 'skills');
symlinkSync(skills, link, process.platform === 'win32' ? 'junction' : 'dir');

const run = (rel, args) => spawnSync(process.execPath, [join(link, rel), ...args], { encoding: 'utf8', cwd: tmpdir() });

test('pick-reviewer prints its JSON through a symlinked skills dir', () => {
  const r = run('adversarial-review/scripts/pick-reviewer.mjs', ['--current-model', 'opus']);
  assert.match(r.stdout, /"reviewer"/);
});

test('codex-review runs its CLI through a symlinked skills dir (usage error, not a silent 0)', () => {
  const r = run('adversarial-review/scripts/codex-review.mjs', []);
  assert.equal(r.status, 2);
});

test('the before-after-proof scripts run their CLI through a symlinked skills dir', () => {
  assert.match(run('before-after-proof/scripts/check-proof-env.mjs', ['--json']).stdout, /"check"/);
  assert.notEqual(run('before-after-proof/scripts/compose-before-after.mjs', []).status, 0);
  assert.notEqual(run('before-after-proof/scripts/publish-pr-media.mjs', []).status, 0);
  assert.notEqual(run('before-after-proof/scripts/record-terminal.mjs', []).status, 0);
});
