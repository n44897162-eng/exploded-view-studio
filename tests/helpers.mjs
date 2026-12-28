import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function makeTempDir(prefix = 'evs-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function removeDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

export function runNode(script, args = [], options = {}) {
  return spawnSync(process.execPath, [path.join(repoRoot, script), ...args], {
    cwd: options.cwd || repoRoot,
    encoding: 'utf8',
    ...options
  });
}

export function loadExample(name) {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, 'examples', name, 'scene.json'), 'utf8'));
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function loadDesign() {
  const code = fs.readFileSync(path.join(repoRoot, 'assets/template/design.js'), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { filename: 'design.js' });
  return sandbox.window.STUDIO_DESIGN;
}

export function loadThree() {
  const code = fs.readFileSync(path.join(repoRoot, 'assets/vendor/three.min.js'), 'utf8');
  const sandbox = { module: { exports: {} }, exports: {}, console: { warn() {} } };
  sandbox.exports = sandbox.module.exports;
  vm.runInNewContext(code, sandbox, { filename: 'three.min.js' });
  return sandbox.module.exports;
}
