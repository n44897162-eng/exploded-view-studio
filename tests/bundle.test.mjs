import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { bundleProject } from '../scripts/bundle.mjs';
import { repoRoot, makeTempDir, removeDir, loadExample, clone } from './helpers.mjs';

function makeProject(spec, options = {}) {
  const parent = makeTempDir('evs-bundle-');
  const dir = path.join(parent, 'project');
  fs.cpSync(path.join(repoRoot, 'assets/template'), dir, { recursive: true });
  fs.cpSync(path.join(repoRoot, 'assets/vendor'), path.join(dir, 'vendor'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'scene.json'), JSON.stringify(spec, null, 2) + '\n', 'utf8');
  fs.writeFileSync(
    path.join(dir, 'scene-spec.js'),
    `window.SCENE_SPEC = ${JSON.stringify(spec, null, 2).replace(/</g, '\\u003c')};\n`,
    'utf8'
  );
  if (options.cssSuffix) fs.appendFileSync(path.join(dir, 'styles.css'), options.cssSuffix, 'utf8');
  return { dir, parent };
}

test('bundle escapes spec strings and inserts licenses before the final body tag', () => {
  const spec = clone(loadExample('camera'));
  spec.product.name = 'Evil </body><!--<script>alert(1)</script>';
  spec.modules[0].title = 'Frame </body> <!--<script>x</script> </style>';
  const { dir, parent } = makeProject(spec, { cssSuffix: '\n/* </style><script>alert(1)</script> */\n' });
  try {
    const result = bundleProject(dir);
    const html = fs.readFileSync(result.file, 'utf8');
    assert.equal((html.match(/<\/body>/g) || []).length, 1, 'only the real closing body tag should remain raw');
    assert.equal((html.match(/<\/style>/g) || []).length, 1, 'only the real closing style tag should remain raw');
    assert.equal((html.match(/<!--<script/g) || []).length, 0, 'raw <!--<script sequence must be escaped');
    const licenseIndex = html.indexOf('id="third-party-licenses"');
    const bodyIndex = html.lastIndexOf('</body>');
    assert.ok(licenseIndex > 0 && licenseIndex < bodyIndex, 'license block must sit before the final </body>');
    const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let match;
    let checked = 0;
    while ((match = scriptPattern.exec(html)) !== null) {
      if (/\bsrc\s*=/i.test(match[1])) continue;
      const typeMatch = /\btype\s*=\s*["']([^"']+)["']/i.exec(match[1]);
      const type = typeMatch ? typeMatch[1].trim().toLowerCase() : '';
      if (type && !['text/javascript', 'application/javascript', 'module'].includes(type)) continue;
      checked += 1;
      assert.doesNotThrow(() => new vm.Script(match[2], { filename: `inline-${checked}` }), `inline script ${checked} should parse`);
    }
    assert.ok(checked >= 4, 'expected inlined scripts to be syntax-checked');
  } finally {
    removeDir(parent);
  }
});

test('bundle throws when index.html has no closing body tag', () => {
  const spec = clone(loadExample('camera'));
  const { dir, parent } = makeProject(spec);
  try {
    const indexPath = path.join(dir, 'index.html');
    const html = fs.readFileSync(indexPath, 'utf8').replace('</body>', '');
    fs.writeFileSync(indexPath, html, 'utf8');
    assert.throws(() => bundleProject(dir), /<\/body> not found/);
  } finally {
    removeDir(parent);
  }
});
