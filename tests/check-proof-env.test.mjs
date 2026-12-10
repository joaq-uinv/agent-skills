import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requiredNodeMajor, checkNodeVersion, checkNpmPath, checkNodeModules } from '../skills/before-after-proof/scripts/check-proof-env.mjs';

test('.nvmrc wins over engines', () => {
  assert.equal(requiredNodeMajor({ nvmrc: 'v24\n', engines: '>=20' }), 24);
  assert.equal(requiredNodeMajor({ nvmrc: null, engines: '>=24 <25' }), 24);
  assert.equal(requiredNodeMajor({}), null);
});

test('wrong Node major fails with a fix', () => {
  const r = checkNodeVersion(24, 'v20.20.2');
  assert.equal(r.status, 'FAIL');
  assert.match(r.fix, /Node 24/);
  assert.equal(checkNodeVersion(24, 'v24.22.1').status, 'PASS');
});

test('a Windows npm under WSL fails; the same path off WSL passes', () => {
  assert.equal(checkNpmPath('/mnt/c/Program Files/nodejs/npm', { isWsl: true }).status, 'FAIL');
  assert.equal(checkNpmPath('/home/u/.nvm/versions/node/v24/bin/npm', { isWsl: true }).status, 'PASS');
  assert.equal(checkNpmPath(null, { isWsl: false }).status, 'FAIL');
});

test('a partial node_modules fails (npm ci that left 3 of 500 packages)', () => {
  const lock = { packages: { '': {}, 'node_modules/react': {}, 'node_modules/@scope/pkg': {}, 'node_modules/react/node_modules/nested': {}, 'node_modules/vite': {}, 'node_modules/zod': {} } };
  assert.equal(checkNodeModules(lock, ['react']).status, 'FAIL');
  assert.equal(checkNodeModules(lock, ['react', '@scope/pkg', 'vite', 'zod']).status, 'PASS');
  assert.equal(checkNodeModules(null, []).status, 'PASS');
});

test('optional and platform-specific packages are not required (e.g. @esbuild/win32-x64 on Linux)', () => {
  const lock = { packages: { 'node_modules/vite': {}, 'node_modules/@esbuild/win32-x64': { optional: true, os: ['win32'] }, 'node_modules/fsevents': { optional: true } } };
  assert.equal(checkNodeModules(lock, ['vite']).status, 'PASS');
});
