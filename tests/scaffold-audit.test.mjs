import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTempDir, removeDir, runNode, loadExample, clone } from './helpers.mjs';

test('scaffold and audit pass on all three examples', () => {
  const parent = makeTempDir('evs-scaffold-');
  try {
    for (const name of ['camera', 'x450', 'audio']) {
      const outDir = path.join(parent, name);
      const scaffold = runNode('scripts/scaffold.mjs', [`examples/${name}/scene.json`, outDir]);
      assert.equal(scaffold.status, 0, `scaffold ${name} failed: ${scaffold.stderr}`);
      for (const file of ['index.html', 'standalone.html', 'scene.json', 'scene-spec.js', 'check-assembly.mjs', 'audit.mjs', 'validate-spec.mjs']) {
        assert.ok(fs.existsSync(path.join(outDir, file)), `${name} missing ${file}`);
      }
      const audit = runNode('scripts/audit.mjs', [outDir]);
      assert.equal(audit.status, 0, `audit ${name} failed: ${audit.stderr}`);
      assert.match(audit.stdout, /PASS/);
    }
  } finally {
    removeDir(parent);
  }
});

test('audit rejects empty, mismatched and executable scene-spec.js without executing it', () => {
  const parent = makeTempDir('evs-audit-');
  try {
    const base = path.join(parent, 'base');
    const scaffold = runNode('scripts/scaffold.mjs', ['examples/camera/scene.json', base]);
    assert.equal(scaffold.status, 0, scaffold.stderr);

    const empty = path.join(parent, 'empty');
    fs.cpSync(base, empty, { recursive: true });
    fs.writeFileSync(path.join(empty, 'scene-spec.js'), '// empty\n', 'utf8');
    const emptyAudit = runNode('scripts/audit.mjs', [empty]);
    assert.equal(emptyAudit.status, 1);
    assert.match(emptyAudit.stderr, /scene-spec\.js does not assign window\.SCENE_SPEC/);

    const malicious = path.join(parent, 'malicious');
    fs.cpSync(base, malicious, { recursive: true });
    fs.writeFileSync(path.join(malicious, 'scene-spec.js'), "this.constructor.constructor('return process')().exit(42);\n", 'utf8');
    const maliciousAudit = runNode('scripts/audit.mjs', [malicious]);
    assert.equal(maliciousAudit.status, 1, 'audit must not execute scene-spec.js');
    assert.match(maliciousAudit.stderr, /scene-spec\.js does not assign window\.SCENE_SPEC/);

    const mismatch = path.join(parent, 'mismatch');
    fs.cpSync(base, mismatch, { recursive: true });
    const spec = loadExample('camera');
    spec.product.name = 'Changed Product';
    fs.writeFileSync(path.join(mismatch, 'scene-spec.js'), `window.SCENE_SPEC = ${JSON.stringify(spec, null, 2)};\n`, 'utf8');
    const mismatchAudit = runNode('scripts/audit.mjs', [mismatch]);
    assert.equal(mismatchAudit.status, 1);
    assert.match(mismatchAudit.stderr, /scene-spec\.js does not match scene\.json/);

    const extraCode = path.join(parent, 'extra-code');
    fs.cpSync(base, extraCode, { recursive: true });
    const validSpec = loadExample('camera');
    fs.writeFileSync(
      path.join(extraCode, 'scene-spec.js'),
      `window.SCENE_SPEC = ${JSON.stringify(validSpec, null, 2)};\nwindow.__pwned = true;\n`,
      'utf8'
    );
    const extraAudit = runNode('scripts/audit.mjs', [extraCode]);
    assert.equal(extraAudit.status, 1);
    assert.match(extraAudit.stderr, /scene-spec\.js contains executable code outside window\.SCENE_SPEC/);
  } finally {
    removeDir(parent);
  }
});

test('audit detects remote CSS constructs and invalid inline scripts', () => {
  const parent = makeTempDir('evs-audit-remote-');
  try {
    const base = path.join(parent, 'base');
    const scaffold = runNode('scripts/scaffold.mjs', ['examples/camera/scene.json', base]);
    assert.equal(scaffold.status, 0, scaffold.stderr);

    const remote = path.join(parent, 'remote');
    fs.cpSync(base, remote, { recursive: true });
    fs.appendFileSync(path.join(remote, 'styles.css'), '\n.x { background: image-set(url(https://evil.example/x.png) 1x); }\n', 'utf8');
    const remoteAudit = runNode('scripts/audit.mjs', [remote]);
    assert.equal(remoteAudit.status, 1);
    assert.match(remoteAudit.stderr, /remote asset reference in styles\.css/);

    const protocolRelative = path.join(parent, 'protocol-relative');
    fs.cpSync(base, protocolRelative, { recursive: true });
    fs.appendFileSync(path.join(protocolRelative, 'styles.css'), '\n@import "//evil.example/x.css";\n', 'utf8');
    const protocolAudit = runNode('scripts/audit.mjs', [protocolRelative]);
    assert.equal(protocolAudit.status, 1);
    assert.match(protocolAudit.stderr, /remote asset reference in styles\.css/);

    const inline = path.join(parent, 'inline');
    fs.cpSync(base, inline, { recursive: true });
    const standalonePath = path.join(inline, 'standalone.html');
    const html = fs.readFileSync(standalonePath, 'utf8').replace('</body>', '<script>const = ;</script></body>');
    fs.writeFileSync(standalonePath, html, 'utf8');
    const inlineAudit = runNode('scripts/audit.mjs', [inline]);
    assert.equal(inlineAudit.status, 1);
    assert.match(inlineAudit.stderr, /standalone\.html inline script \d+ has invalid syntax/);
  } finally {
    removeDir(parent);
  }
});

test('scaffold reports a clean error when output path is a file', () => {
  const parent = makeTempDir('evs-scaffold-file-');
  try {
    const filePath = path.join(parent, 'not-a-dir');
    fs.writeFileSync(filePath, 'x', 'utf8');
    const result = runNode('scripts/scaffold.mjs', ['examples/camera/scene.json', filePath]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /output path is not a directory/);
    assert.doesNotMatch(result.stderr, /ENOTDIR/);
  } finally {
    removeDir(parent);
  }
});

test('scaffold refuses a spec with an external module marked internal', () => {
  const parent = makeTempDir('evs-scaffold-internal-');
  try {
    const spec = clone(loadExample('camera'));
    spec.assembly.internal.push('10');
    const specPath = path.join(parent, 'bad.json');
    fs.writeFileSync(specPath, JSON.stringify(spec, null, 2), 'utf8');
    const outDir = path.join(parent, 'out');
    const result = runNode('scripts/scaffold.mjs', [specPath, outDir]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /internal containment violations/);
    assert.equal(fs.existsSync(outDir), false);
  } finally {
    removeDir(parent);
  }
});
