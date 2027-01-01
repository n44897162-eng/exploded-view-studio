import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { repoRoot, makeTempDir, removeDir, runNode, loadExample, loadDesign, loadThree } from './helpers.mjs';

const EXAMPLES = ['camera', 'x450', 'audio'];

function loadGeometryModule(THREE) {
  const code = fs.readFileSync(path.join(repoRoot, 'assets/template/geometry.js'), 'utf8');
  const sandbox = { window: {}, THREE };
  vm.runInNewContext(code, sandbox, { filename: 'geometry.js' });
  return sandbox.window.STUDIO_GEOMETRY;
}

function loadUiModule() {
  const code = fs.readFileSync(path.join(repoRoot, 'assets/template/ui.js'), 'utf8');
  const sandbox = { window: {}, document: {} };
  vm.runInNewContext(code, sandbox, { filename: 'ui.js' });
  return sandbox.window.STUDIO_UI;
}

test('full validate -> check-assembly -> scaffold -> audit pipeline passes for all example scenes', () => {
  const parent = makeTempDir('evs-examples-e2e-');
  try {
    for (const name of EXAMPLES) {
      const specRel = `examples/${name}/scene.json`;
      const outDir = path.join(parent, name);

      const validate = runNode('scripts/validate-spec.mjs', [specRel]);
      assert.equal(validate.status, 0, `validate-spec failed for ${name}: ${validate.stderr}`);
      assert.match(validate.stdout, /^OK\s+/);

      const assembly = runNode('scripts/check-assembly.mjs', [specRel]);
      assert.equal(assembly.status, 0, `check-assembly failed for ${name}: ${assembly.stderr}`);
      assert.match(assembly.stdout, /^PASS\s+assembly/);

      const scaffold = runNode('scripts/scaffold.mjs', [specRel, outDir]);
      assert.equal(scaffold.status, 0, `scaffold failed for ${name}: ${scaffold.stderr}`);
      assert.match(scaffold.stdout, /^OK\s+scaffolded/);

      const expectedFiles = [
        'index.html',
        'standalone.html',
        'styles.css',
        'design.js',
        'geometry.js',
        'ui.js',
        'engine.js',
        'scene.json',
        'scene-spec.js',
        'vendor/three.min.js',
        'check-assembly.mjs',
        'audit.mjs',
        'validate-spec.mjs',
        'README.md'
      ];
      for (const rel of expectedFiles) {
        const full = path.join(outDir, rel);
        assert.ok(fs.existsSync(full), `${name} missing ${rel}`);
        assert.ok(fs.statSync(full).size > 0, `${name} empty ${rel}`);
      }

      const indexHtml = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
      const scriptOrder = [
        'vendor/three.min.js',
        'design.js',
        'scene-spec.js',
        'geometry.js',
        'ui.js',
        'engine.js'
      ];
      let prevIdx = -1;
      for (const src of scriptOrder) {
        const idx = indexHtml.indexOf(`src="${src}"`);
        assert.ok(idx > prevIdx, `${name} index.html must load ${src} in order`);
        prevIdx = idx;
      }

      const standaloneHtml = fs.readFileSync(path.join(outDir, 'standalone.html'), 'utf8');
      assert.ok(standaloneHtml.includes('data:font/woff2;base64,'), `${name} standalone.html must embed fonts`);
      assert.ok(standaloneHtml.includes('id="third-party-licenses"'), `${name} standalone.html must embed licenses`);
      const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
      let match;
      let inlineJsCount = 0;
      while ((match = scriptPattern.exec(standaloneHtml)) !== null) {
        assert.doesNotMatch(match[1], /\bsrc\s*=/i, `${name} standalone.html must not contain external script tags`);
        const typeMatch = /\btype\s*=\s*["']([^"']+)["']/i.exec(match[1]);
        const type = typeMatch ? typeMatch[1].trim().toLowerCase() : '';
        if (type && !['text/javascript', 'application/javascript', 'module'].includes(type)) continue;
        inlineJsCount += 1;
        assert.doesNotThrow(
          () => new vm.Script(match[2], { filename: `${name}-standalone-script-${inlineJsCount}` }),
          `${name} standalone inline script ${inlineJsCount} failed syntax check`
        );
      }
      assert.equal(inlineJsCount, scriptOrder.length, `${name} standalone.html should inline all ${scriptOrder.length} scripts`);

      const audit = runNode('scripts/audit.mjs', [outDir]);
      assert.equal(audit.status, 0, `audit failed for ${name}: ${audit.stderr}`);
      assert.match(audit.stdout, /^PASS\s+/);
    }
  } finally {
    removeDir(parent);
  }
});

test('modular STUDIO_GEOMETRY builds materials, stage, and assemblies for all example scenes', () => {
  const THREE = loadThree();
  const designResolver = loadDesign();
  const geometry = loadGeometryModule(THREE);

  for (const part of [
    { type: 'box', size: [0.2, 0.3, 0.4] },
    { type: 'cylinder', radiusTop: 0.1, radiusBottom: 0.15, height: 0.5 },
    { type: 'cone', radius: 0.2, height: 0.6 },
    { type: 'sphere', radius: 0.25 },
    { type: 'torus', radius: 0.3, tube: 0.04 },
    { type: 'ring', inner: 0.2, outer: 0.3 },
    { type: 'plane', width: 0.4, height: 0.4 },
    { type: 'tube', points: [[0, 0, 0], [0.2, 0.1, 0], [0.4, 0, 0]], radius: 0.02 }
  ]) {
    const g = geometry.geometryFor(part);
    assert.ok(g && g.isBufferGeometry, `geometryFor(${part.type}) should return a BufferGeometry`);
  }

  for (const name of EXAMPLES) {
    const spec = loadExample(name);
    const design = designResolver.resolve(spec);
    const scene = new THREE.Scene();
    const { materials, accentColor } = geometry.createMaterials({ palette: spec.palette || {}, design, microSurface: null });
    assert.ok(materials.body && materials.glass && materials.floor, `${name} should create PBR material table`);

    const env = geometry.createStageEnvironment({ scene, design, materials, contactShadowTexture: null });
    assert.ok(env.key && env.floorGroup && env.dust, `${name} should create stage environment`);

    const assembly = geometry.buildAssembly({ scene, modulesData: spec.modules, materials, accentColor });
    assert.equal(assembly.modules.length, spec.modules.length, `${name} module count mismatch`);
    assert.ok(assembly.selectable.length > 0, `${name} should collect selectable meshes`);
    assert.equal(assembly.connectorPositions.length, spec.modules.length * 6, `${name} connector buffer length`);
    assert.ok(Number.isFinite(assembly.assembledFloorY), `${name} assembledFloorY should be finite`);
    for (const mod of assembly.modules) {
      assert.ok(Number.isFinite(mod.baseMinY), `${name} module ${mod.data.id} baseMinY should be finite`);
    }
  }
});

test('modular STUDIO_UI exports helpers and escapes HTML safely', () => {
  const ui = loadUiModule();
  assert.equal(typeof ui.createUI, 'function');
  assert.equal(typeof ui.showStageMessage, 'function');
  assert.equal(
    ui.escapeHtml(`<script>alert("x" & 'y')</script>`),
    '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
  );
});
