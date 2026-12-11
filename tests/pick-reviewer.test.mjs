import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectReviewRule, otherModel, pickReviewer } from '../skills/adversarial-review/scripts/pick-reviewer.mjs';

test('a project that defines its own review wins over everything', () => {
  const files = { 'CLAUDE.md': '# Rules\n- Adversarial review via a Sonnet subagent, not Codex.\n', 'AGENTS.md': null };
  const rule = projectReviewRule(files);
  assert.deepEqual(rule, { file: 'CLAUDE.md', line: 2, text: '- Adversarial review via a Sonnet subagent, not Codex.' });
  const r = pickReviewer({ projectRule: rule, codexAvailable: true, currentModel: 'claude-opus-5-5' });
  assert.equal(r.reviewer, 'project');
});

test('instructions that never mention a review define no rule', () => {
  assert.equal(projectReviewRule({ 'CLAUDE.md': 'Use npm. Reply in English.\nCode review is welcome.\n' }), null);
  assert.equal(projectReviewRule({}), null);
});

test('Codex is used when installed and the project defines nothing', () => {
  const r = pickReviewer({ projectRule: null, codexAvailable: true, currentModel: 'claude-opus-5-5' });
  assert.equal(r.reviewer, 'codex');
  assert.match(r.command, /codex-review\.mjs/);
});

test('without Codex the subagent runs on a different model than the author', () => {
  assert.equal(otherModel('claude-opus-5-5'), 'sonnet');
  assert.equal(otherModel('opus'), 'sonnet');
  assert.equal(otherModel('claude-sonnet-5-5'), 'opus');
  assert.equal(otherModel('claude-haiku-5-5'), 'sonnet');
  const r = pickReviewer({ projectRule: null, codexAvailable: false, currentModel: 'claude-sonnet-5-5' });
  assert.deepEqual({ reviewer: r.reviewer, model: r.model }, { reviewer: 'subagent', model: 'opus' });
});

test('an unknown author model still gets a reviewer, flagged as possibly the same model', () => {
  const r = pickReviewer({ projectRule: null, codexAvailable: false, currentModel: undefined });
  assert.equal(r.reviewer, 'subagent');
  assert.equal(r.model, 'sonnet');
  assert.match(r.note, /same model/);
});

test('a line that only points to the adversarial-review skill is not a project procedure', () => {
  assert.equal(projectReviewRule({ 'CLAUDE.md': '- Before merging, use the adversarial-review skill.\n' }), null);
});

test('a project rule still carries the fallback reviewer, in case the line forbids reviews', () => {
  const rule = { file: 'CLAUDE.md', line: 1, text: 'Never use adversarial review here.' };
  const r = pickReviewer({ projectRule: rule, codexAvailable: false, currentModel: 'claude-opus-5-5' });
  assert.equal(r.reviewer, 'project');
  assert.deepEqual(r.fallback, { reviewer: 'subagent', model: 'sonnet' });
  assert.equal(pickReviewer({ projectRule: rule, codexAvailable: true, currentModel: 'opus' }).fallback.reviewer, 'codex');
});
