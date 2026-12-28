import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSpec } from '../scripts/validate-spec.mjs';
import { loadExample, clone } from './helpers.mjs';

const errorsOf = spec => validateSpec(spec).errors;
const baseSpec = () => clone(loadExample('camera'));

test('bundled examples validate without errors', () => {
  for (const name of ['camera', 'x450', 'audio']) {
    const result = validateSpec(loadExample(name), name);
    assert.deepEqual(result.errors, [], `${name}: ${result.errors.join('; ')}`);
  }
});

test('isVec3 rejects null, empty strings, booleans, Infinity and numeric strings', () => {
  for (const bad of [[null, null, null], ['', '', ''], [true, false, true], [Infinity, 0, 0], ['1', '2', '3']]) {
    const spec = baseSpec();
    spec.modules[0].base = bad;
    assert.ok(errorsOf(spec).some(error => error.includes('base')), `expected base error for ${JSON.stringify(bad)}`);
  }
});

test('camera validation rejects malformed fields and accepts zero theta/autoSpeed', () => {
  const cases = [
    [{ fov: -40 }, 'camera.fov'],
    [{ fov: 120 }, 'camera.fov'],
    [{ fov: '34' }, 'camera.fov'],
    [{ theta: 'abc' }, 'camera.theta'],
    [{ phi: Infinity }, 'camera.phi'],
    [{ target: {} }, 'camera.target'],
    [{ target: 5 }, 'camera.target'],
    [{ minRadius: 0 }, 'camera.minRadius'],
    [{ maxRadius: -1 }, 'camera.maxRadius'],
    [{ fitPadding: 0 }, 'camera.fitPadding'],
    [{ autoSpeed: -0.1 }, 'camera.autoSpeed']
  ];
  for (const [patch, expected] of cases) {
    const spec = baseSpec();
    spec.camera = { ...spec.camera, ...patch };
    assert.ok(errorsOf(spec).some(error => error.includes(expected)), `expected ${expected} for ${JSON.stringify(patch)}`);
  }
  const zero = baseSpec();
  zero.camera = { ...zero.camera, theta: 0, autoSpeed: 0 };
  assert.deepEqual(errorsOf(zero), []);
});

test('module specs and components must be well-formed', () => {
  const badSpecs = baseSpec();
  badSpecs.modules[0].specs = [null];
  assert.ok(errorsOf(badSpecs).some(error => error.includes('specs[0]')));

  const badPair = baseSpec();
  badPair.modules[0].specs = [['a', 1]];
  assert.ok(errorsOf(badPair).some(error => error.includes('specs[0][1]')));

  const badComponents = baseSpec();
  badComponents.modules[0].components = ['ok', 42];
  assert.ok(errorsOf(badComponents).some(error => error.includes('components[1]')));
});

test('geometry fields reject non-finite and non-positive values', () => {
  const cases = [
    [{ type: 'cone', radius: 'abc', height: 0.7 }, 'radius'],
    [{ type: 'cone', radius: 0.3, height: -1 }, 'height'],
    [{ type: 'sphere', radius: 'abc' }, 'radius'],
    [{ type: 'plane', width: 'abc', height: 0.5 }, 'width'],
    [{ type: 'cylinder', radius: 0.2, height: 'abc' }, 'height'],
    [{ type: 'cylinder', radiusTop: 0.2, radiusBottom: -0.1, height: 0.5 }, 'radiusBottom'],
    [{ type: 'tube', points: [1, 2], radius: 0.02 }, 'points'],
    [{ type: 'tube', points: [[0, 0, 0], [1, 0, 0]], radius: 'abc' }, 'radius'],
    [{ type: 'tube', points: [[0, 0, 0], [1, 0, 0]], radius: 0.02, tubularSegments: 1000 }, 'tubularSegments'],
    [{ type: 'tube', points: [[0, 0, 0], [1, 0, 0]], radius: 0.02, radialSegments: 100 }, 'radialSegments'],
    [{ type: 'box', size: [Infinity, 1, 1] }, 'size'],
    [{ type: 'box', size: [0, 1, 1] }, 'size'],
    [{ type: 'torus', radius: 'abc', tube: 0.04 }, 'radius'],
    [{ type: 'ring', outer: 0.2, inner: 0.3 }, 'outer']
  ];
  for (const [part, expected] of cases) {
    const spec = baseSpec();
    spec.modules[0].parts = [part];
    assert.ok(errorsOf(spec).some(error => error.includes(expected)), `expected ${expected} for ${JSON.stringify(part)}`);
  }
});

test('part.mat rejects Object.prototype keys', () => {
  for (const mat of ['constructor', 'toString', '__proto__', 'valueOf']) {
    const spec = baseSpec();
    spec.modules[0].parts[0].mat = mat;
    assert.ok(errorsOf(spec).some(error => error.includes('mat') && error.includes('not allowed')), `expected mat rejection for ${mat}`);
  }
});

test('design colors and scene reject remote CSS constructs', () => {
  const badValues = [
    'image-set(url(x) 1x)',
    'cross-fade(a, b)',
    '//evil.example/x',
    'http://evil.example/x',
    'https://evil.example/x',
    'url(https://evil.example/x)',
    '@import "https://evil.example/x"'
  ];
  for (const value of badValues) {
    const spec = baseSpec();
    spec.design = { ...spec.design, colors: { ...spec.design.colors, accent: value } };
    assert.ok(errorsOf(spec).some(error => error.includes('design.colors.accent')), `expected color rejection for ${value}`);
    const sceneSpec = baseSpec();
    sceneSpec.design = { ...sceneSpec.design, scene: { ...(sceneSpec.design.scene || {}), background: value } };
    assert.ok(errorsOf(sceneSpec).some(error => error.includes('design.scene.background')), `expected scene rejection for ${value}`);
  }
});

test('missing assembly block produces a warning', () => {
  const spec = baseSpec();
  delete spec.assembly;
  const result = validateSpec(spec);
  assert.deepEqual(result.errors, []);
  assert.ok(result.warnings.some(warning => warning.includes('assembly block missing')));
});

test('module ids must be strings', () => {
  const spec = baseSpec();
  spec.modules[0].id = 1;
  assert.ok(errorsOf(spec).some(error => error.includes('modules[0].id')));
});
