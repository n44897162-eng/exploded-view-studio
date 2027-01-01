#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { isDeepStrictEqual } from 'node:util';
import { validateSpec } from './validate-spec.mjs';
import { checkAssembly } from './check-assembly.mjs';

const target = path.resolve(process.argv[2] || '.');
const required = [
  'index.html', 'standalone.html', 'styles.css', 'geometry.js', 'ui.js', 'engine.js', 'design.js', 'scene-spec.js', 'vendor/three.min.js',
  'scene.json', 'check-assembly.mjs',
  'fonts/space-grotesk-latin-wght-normal.woff2',
  'fonts/newsreader-latin-wght-normal.woff2',
  'fonts/manrope-latin-wght-normal.woff2',
  'fonts/ibm-plex-mono-latin-400-normal.woff2',
  'fonts/ibm-plex-mono-latin-500-normal.woff2',
  'LICENSES/ISC-lucide.txt',
  'LICENSES/OFL-space-grotesk.txt',
  'LICENSES/OFL-newsreader.txt',
  'LICENSES/OFL-manrope.txt',
  'LICENSES/OFL-ibm-plex-mono.txt'
];
const failures = [];
const warnings = [];
const readText = file => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';

function isOnlyTrivia(text) {
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch) || ch === ';') { i += 1; continue; }
    if (text.startsWith('//', i)) {
      const end = text.indexOf('\n', i + 2);
      if (end === -1) return true;
      i = end + 1;
      continue;
    }
    if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) return false;
      i = end + 2;
      continue;
    }
    return false;
  }
  return true;
}

function extractSceneSpec(source) {
  const match = /window\.SCENE_SPEC\s*=\s*/.exec(source);
  if (!match) return { error: 'scene-spec.js does not assign window.SCENE_SPEC' };
  if (!isOnlyTrivia(source.slice(0, match.index))) return { error: 'scene-spec.js contains executable code before window.SCENE_SPEC' };
  let pos = match.index + match[0].length;
  while (pos < source.length) {
    if (/\s/.test(source[pos])) { pos += 1; continue; }
    if (source.startsWith('/*', pos)) {
      const end = source.indexOf('*/', pos + 2);
      if (end === -1) break;
      pos = end + 2;
      continue;
    }
    if (source.startsWith('//', pos)) {
      const end = source.indexOf('\n', pos + 2);
      if (end === -1) break;
      pos = end + 1;
      continue;
    }
    break;
  }
  if (source[pos] !== '{' && source[pos] !== '[') return { error: 'scene-spec.js assignment is not a JSON object' };
  const start = pos;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (depth === 0) {
        if (!isOnlyTrivia(source.slice(i + 1))) return { error: 'scene-spec.js contains executable code outside window.SCENE_SPEC' };
        const payload = source.slice(start, i + 1);
        try {
          return { value: JSON.parse(payload) };
        } catch (error) {
          return { error: `scene-spec.js payload is not valid JSON: ${error.message}` };
        }
      }
    }
  }
  return { error: 'scene-spec.js payload is truncated' };
}

for (const file of required) {
  if (!fs.existsSync(path.join(target, file))) failures.push(`missing ${file}`);
}

if (!failures.length) {
  const html = fs.readFileSync(path.join(target, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(target, 'styles.css'), 'utf8');
  const geometry = fs.readFileSync(path.join(target, 'geometry.js'), 'utf8');
  const ui = fs.readFileSync(path.join(target, 'ui.js'), 'utf8');
  const engine = fs.readFileSync(path.join(target, 'engine.js'), 'utf8');
  const design = fs.readFileSync(path.join(target, 'design.js'), 'utf8');
  const specSource = fs.readFileSync(path.join(target, 'scene-spec.js'), 'utf8');
  const standalone = readText(path.join(target, 'standalone.html'));
  const runtimeJs = `${geometry}\n${ui}\n${engine}`;

  const remotePatterns = [
    /(?:src|href|poster|action|data)\s*=\s*["']?\s*(?:https?:)?\/\//i,
    /\bsrcset\s*=\s*["']?[^"'>]*(?:https?:|\/\/)/i,
    /url\(\s*["']?\s*(?:https?:)?\/\//i,
    /@import\s+(?:url\(\s*)?["']?\s*(?:https?:)?\/\//i,
    /@import\s+["']https?:/i,
    /fetch\(\s*["'`]\s*(?:https?:)?\/\//i,
    /image-set\s*\(/i,
    /cross-fade\s*\(/i,
    /\bXMLHttpRequest\b/,
    /\bWebSocket\b/,
    /\bimport\s*\(/
  ];
  for (const [name, text] of [
    ['index.html', html], ['styles.css', css], ['geometry.js', geometry], ['ui.js', ui],
    ['engine.js', engine], ['design.js', design], ['scene-spec.js', specSource], ['standalone.html', standalone]
  ]) {
    if (remotePatterns.some(pattern => pattern.test(text))) failures.push(`remote asset reference in ${name}`);
  }
  if (!/<script\s+src=["']design\.js["']/.test(html)) failures.push('index.html does not load design.js');
  if (!/<script\s+src=["']geometry\.js["']/.test(html)) failures.push('index.html does not load geometry.js');
  if (!/<script\s+src=["']ui\.js["']/.test(html)) failures.push('index.html does not load ui.js');
  if (!/<script\s+src=["']engine\.js["']/.test(html)) failures.push('index.html does not load engine.js');
  if (!/STUDIO_DESIGN/.test(engine)) failures.push('engine.js does not consume STUDIO_DESIGN');
  if (!/STUDIO_GEOMETRY/.test(geometry) || !/STUDIO_GEOMETRY/.test(engine)) failures.push('geometry.js/engine.js STUDIO_GEOMETRY hook not wired');
  if (!/STUDIO_UI/.test(ui) || !/STUDIO_UI/.test(engine)) failures.push('ui.js/engine.js STUDIO_UI hook not wired');
  if (!/--stage-bg/.test(css) || !/data-layout/.test(css)) warnings.push('themed CSS tokens not found in styles.css');
  if (!/data-pattern/.test(css)) warnings.push('pattern hooks not found in styles.css');
  if (!/body\.dataset\.pattern/.test(design) || !/COPY_BY_PRESET/.test(design)) failures.push('pattern/copy art-direction hooks not wired in design.js');
  if (!/@font-face/.test(css) || !/url\(["']?\.\/fonts\//.test(css)) failures.push('local @font-face bundle not found in styles.css');
  if (!/class=["']svg-sprite["']/.test(html) || !/<symbol\s+id=["']i-/.test(html)) failures.push('inline icon sprite not found in index.html');
  if (!/stageMotifUse/.test(html) || !/DESIGN\.motif/.test(runtimeJs)) failures.push('theme motif hook not wired through template runtime');
  if (!/class=["']stage-signature["']/.test(html) || !/data-stage/.test(css)) failures.push('product stage-signature layer not wired');
  if (!/stageMethod/.test(html) || !/dataset\.stage/.test(runtimeJs)) failures.push('identity/stage method hook not wired');
  if (!/view-label/.test(html) || !/view-label/.test(runtimeJs)) failures.push('dynamic view labels not wired');
  if (!/connectorPositions/.test(runtimeJs) || !/connectorLines/.test(runtimeJs)) failures.push('exploded-path connector layer not wired');
  const uiLabels = ['全部拆解', '收合装配', '下一模块', '聚焦查看'];
  for (const label of uiLabels) if (!`${html}${runtimeJs}`.includes(label)) failures.push(`missing UI label ${label}`);
  if (/[\uFFFD\uE000-\uF8FF]/.test(`${html}${runtimeJs}${design}`)) failures.push('replacement/private-use glyph corruption in template text');
  if (!/floorY\s*=\s*Math\.min\(floorY, module\.baseMinY \+ module\.offset\.y \* module\.state\)/.test(engine)) failures.push('dynamic stage floor fix not found in engine.js');
  if (/(#topdebug|#matdebug|#explodeddebug|#layoutdebug|#fitdebug|#opacitydebug)/.test(runtimeJs)) failures.push('debug branch still present in template runtime');
  if (!/pointer:\s*coarse/.test(engine)) warnings.push('compact/coarse-pointer mobile handling not found in engine.js');
  if (!/touchstart/.test(engine) || !/touchmove/.test(engine)) warnings.push('pinch/touch handling not found in engine.js');
  if (!/Math\.min\(window\.devicePixelRatio \|\| 1, 2\.5\)/.test(engine)) warnings.push('high-DPI viewport cap not found in engine.js');
  if (!/visibilitychange/.test(engine)) warnings.push('visibility pause not found in engine.js');

  const standaloneMarkup = standalone.replace(/<script\b(?![^>]*\bsrc\s*=)[^>]*>[\s\S]*?<\/script>/gi, '<script></script>');
  if (/<script\b[^>]*\bsrc\s*=/i.test(standaloneMarkup)) failures.push('standalone.html still references an external script');
  if (/<link\b[^>]*\bhref\s*=\s*["']styles\.css["']/i.test(standaloneMarkup)) failures.push('standalone.html still references an external stylesheet');
  if (!/data:font\/woff2;base64,/.test(standalone)) failures.push('standalone.html does not embed local font data');
  if (!/third-party-licenses/.test(standalone)) failures.push('standalone.html is missing embedded license notices');

  const scriptTagPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let scriptMatch;
  let inlineScriptIndex = 0;
  while ((scriptMatch = scriptTagPattern.exec(standalone)) !== null) {
    const attrs = scriptMatch[1];
    const code = scriptMatch[2];
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const typeMatch = /\btype\s*=\s*["']([^"']+)["']/i.exec(attrs);
    const type = typeMatch ? typeMatch[1].trim().toLowerCase() : '';
    if (type && !['text/javascript', 'application/javascript', 'module'].includes(type)) continue;
    inlineScriptIndex += 1;
    try {
      new vm.Script(code, { filename: `standalone.html#script-${inlineScriptIndex}` });
    } catch (error) {
      failures.push(`standalone.html inline script ${inlineScriptIndex} has invalid syntax: ${error.message}`);
    }
  }

  for (const [name, source] of [['design.js', design], ['geometry.js', geometry], ['ui.js', ui], ['engine.js', engine], ['scene-spec.js', specSource]]) {
    try {
      new vm.Script(source, { filename: name });
    } catch (error) {
      failures.push(`${name} has invalid syntax: ${error.message}`);
    }
  }

  let spec;
  try {
    spec = JSON.parse(fs.readFileSync(path.join(target, 'scene.json'), 'utf8'));
  } catch (error) {
    failures.push(`cannot parse scene.json: ${error.message}`);
  }
  if (spec !== undefined) {
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
      failures.push('scene.json must contain a JSON object');
    } else {
      const extracted = extractSceneSpec(specSource);
      if (extracted.error) failures.push(extracted.error);
      else if (!isDeepStrictEqual(extracted.value, spec)) failures.push('scene-spec.js does not match scene.json');
      const result = validateSpec(spec, 'scene-spec');
      failures.push(...result.errors);
      warnings.push(...result.warnings);
      if (result.errors.length === 0) {
        let collision;
        try {
          collision = checkAssembly(spec);
        } catch (error) {
          failures.push(`cannot check assembly: ${error.message}`);
        }
        if (collision) {
          if (collision.unapproved.length) {
            const pairs = [...new Set(collision.unapproved.map(item => item.modules.join('/')))].slice(0, 6);
            failures.push(`assembly has ${collision.unapproved.length} unapproved intersections (${pairs.join(', ')}); fix geometry or declare reviewed mates`);
          }
          if (collision.internalViolations?.length) {
            const ids = [...new Set(collision.internalViolations.map(item => item.module))].slice(0, 6);
            failures.push(`assembly has ${collision.internalViolations.length} internal containment violations (${ids.join(', ')}); internal modules must be enclosed by external modules`);
          }
          if (collision.review.status !== 'passed') {
            failures.push('assembly.review.status must be passed after visual self-review');
          }
          if (failures.length === 0) {
            const parts = result.parts;
            const size = ['index.html', 'styles.css', 'design.js', 'geometry.js', 'ui.js', 'engine.js', 'scene-spec.js']
              .map(file => fs.statSync(path.join(target, file)).size)
              .reduce((sum, value) => sum + value, 0);
            const standaloneKB = (fs.statSync(path.join(target, 'standalone.html')).size / 1024).toFixed(1);
            const theme = spec.design?.preset || 'auto';
            const research = spec.research?.mode || 'missing';
            const identity = spec.identity?.archetype || 'inferred';
            const stage = spec.identity?.stage || 'auto';
            const views = Array.isArray(spec.identity?.views) ? spec.identity.views.map(view => view.label).join('/') : 'auto';
            console.log(`PASS  ${target}`);
            console.log(`      ${result.modules} modules | ${parts} parts | ${result.mass} g | ${(size / 1024).toFixed(1)} KB source | ${standaloneKB} KB standalone`);
            console.log(`      design ${theme} | identity ${identity}/${stage} | views ${views} | research ${research}`);
            console.log(`      local fonts/icons | stage grammar | connectors | offline standalone | no remote URLs | no debug branches`);
            console.log(`      assembly ${collision.unapproved.length} unapproved | ${collision.internalModules} internal modules | ${collision.internalHits} internal overlaps | ${collision.internalViolations?.length || 0} internal violations | review ${collision.review.status}`);
          }
        }
      }
    }
  }
}

if (warnings.length) {
  for (const warning of warnings) console.log(`WARN  ${warning}`);
}
if (failures.length) {
  console.error(`FAIL  ${target}`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
