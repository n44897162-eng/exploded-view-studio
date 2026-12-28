import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAssembly, formatReport, eulerAxes } from '../scripts/check-assembly.mjs';
import { loadExample, clone, loadThree } from './helpers.mjs';

const reviewPassed = { status: 'passed', reviewedAt: '2026-01-01', notes: 'reviewed for test' };

function twoModuleSpec(partsA, partsB, extra = {}) {
  return {
    product: { name: 'Test', totalMass: 2 },
    modules: [
      { id: '01', title: 'A', mass: 1, base: [0, 0, 0], parts: partsA },
      { id: '02', title: 'B', mass: 1, base: [0, 0, 0], parts: partsB }
    ],
    assembly: { tolerance: 0.004, review: reviewPassed, ...extra }
  };
}

test('eulerAxes matches Three.js XYZ rotation matrix', () => {
  const THREE = loadThree();
  for (const rot of [[0.3, 0.7, 1.1], [1.2, -0.4, 2.0], [0, 0, 0], [0.5, 0, 0], [0, 0.8, 0], [0, 0, 1.3]]) {
    const axes = eulerAxes(rot);
    const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'XYZ'));
    const e = matrix.elements;
    const expected = [
      [e[0], e[1], e[2]],
      [e[4], e[5], e[6]],
      [e[8], e[9], e[10]]
    ];
    for (let i = 0; i < 3; i += 1) {
      for (let j = 0; j < 3; j += 1) {
        assert.ok(Math.abs(axes[i][j] - expected[i][j]) < 1e-9, `rot ${rot} axis ${i} comp ${j}: ${axes[i][j]} vs ${expected[i][j]}`);
      }
    }
  }
});

test('cone default radius and height match engine defaults', () => {
  const spec = twoModuleSpec(
    [{ type: 'box', size: [0.1, 0.1, 0.1], pos: [0, 0, 0] }],
    [{ type: 'cone', pos: [0.34, 0, 0] }]
  );
  const report = checkAssembly(spec);
  assert.ok(report.unapproved.some(item => item.modules.includes('02')), 'default cone radius 0.3 should overlap box at x=0.34');

  const specY = twoModuleSpec(
    [{ type: 'box', size: [0.1, 0.1, 0.1], pos: [0, 0, 0] }],
    [{ type: 'cone', pos: [0, 0.39, 0] }]
  );
  const reportY = checkAssembly(specY);
  assert.ok(reportY.unapproved.some(item => item.modules.includes('02')), 'default cone height 0.7 should overlap box at y=0.39');
});

test('invalid tolerance throws instead of silently passing', () => {
  const spec = twoModuleSpec(
    [{ type: 'box', size: [0.2, 0.2, 0.2] }],
    [{ type: 'box', size: [0.2, 0.2, 0.2] }]
  );
  for (const bad of [NaN, -1, 'abc', null, Infinity]) {
    assert.throws(() => checkAssembly(spec, { tolerance: bad }), /tolerance/);
  }
  const specBad = clone(spec);
  specBad.assembly.tolerance = 'abc';
  assert.throws(() => checkAssembly(specBad), /tolerance/);
  assert.doesNotThrow(() => checkAssembly(spec, { tolerance: 0 }));
});

test('malformed module and part fields do not throw', () => {
  const spec = {
    modules: [
      null,
      {
        id: '01',
        base: 'bad',
        parts: [
          null,
          { type: 'box', pos: 'bad', rot: 5, size: 'bad', scale: 'bad' },
          { type: 'tube', points: [1, 2], radius: 'bad' }
        ]
      },
      { id: '02', base: [0, 0, 0], parts: [{ type: 'box', size: [0.2, 0.2, 0.2] }] }
    ],
    assembly: { review: reviewPassed }
  };
  assert.doesNotThrow(() => checkAssembly(spec));
  const report = checkAssembly(spec);
  assert.equal(typeof report.passed, 'boolean');
});

test('tube parts participate in overlap checking', () => {
  const spec = twoModuleSpec(
    [{ type: 'box', size: [0.2, 0.2, 0.2], pos: [0, 0, 0] }],
    [{ type: 'tube', points: [[-0.5, 0, 0], [0.5, 0, 0]], radius: 0.05 }]
  );
  const report = checkAssembly(spec);
  assert.ok(report.unapproved.some(item => item.types.includes('tube')), 'tube crossing box should be unapproved');
});

test('collision:false does not bypass the gate', () => {
  const spec = twoModuleSpec(
    [{ type: 'box', size: [0.2, 0.2, 0.2], pos: [0, 0, 0] }],
    [{ type: 'box', size: [0.2, 0.2, 0.2], pos: [0.1, 0, 0], collision: false }]
  );
  const report = checkAssembly(spec);
  assert.ok(report.unapproved.length > 0);
});

test('internal modules must be enclosed by external modules', () => {
  const external = twoModuleSpec(
    [{ type: 'box', size: [0.2, 0.2, 0.2], pos: [0, 0, 0] }],
    [{ type: 'box', size: [0.2, 0.2, 0.2], pos: [2, 0, 0] }],
    { internal: ['02'] }
  );
  const bad = checkAssembly(external);
  assert.equal(bad.passed, false);
  assert.ok(bad.internalViolations.length > 0);
  assert.match(formatReport(bad), /internal containment violations/);

  const enclosed = twoModuleSpec(
    [{ type: 'box', size: [2, 2, 2], pos: [0, 0, 0] }],
    [{ type: 'box', size: [0.2, 0.2, 0.2], pos: [0, 0, 0] }],
    { internal: ['02'] }
  );
  const good = checkAssembly(enclosed);
  assert.equal(good.passed, true);
  assert.equal(good.internalViolations.length, 0);
});

test('all bundled examples pass the assembly gate', () => {
  for (const name of ['camera', 'x450', 'audio']) {
    const report = checkAssembly(loadExample(name));
    assert.equal(report.passed, true, `${name}: ${formatReport(report)}`);
    assert.equal(report.unapproved.length, 0);
    assert.equal(report.internalViolations.length, 0);
  }
});
