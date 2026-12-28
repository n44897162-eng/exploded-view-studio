import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDesign } from './helpers.mjs';

test('rgba derives translucent tokens from rgb(), hsl(), 8-digit hex and color-mix fallback', () => {
  const design = loadDesign();

  const rgb = design.resolve({ design: { preset: 'atelier', colors: { accent: 'rgb(255, 0, 0)' } } });
  assert.equal(rgb.colors.accentSoft, 'rgba(255, 0, 0, 0.13)');
  assert.equal(rgb.colors.accentLine, 'rgba(255, 0, 0, 0.46)');
  assert.match(rgb.colors.accentWash, /rgba\(255, 0, 0, 0\.09\)/);
  assert.match(rgb.colors.accentWash, /rgba\(255, 0, 0, 0\.015\)/);

  const hsl = design.resolve({ design: { preset: 'atelier', colors: { accent: 'hsl(0, 100%, 50%)' } } });
  assert.equal(hsl.colors.accentSoft, 'rgba(255, 0, 0, 0.13)');

  const hex8 = design.resolve({ design: { preset: 'atelier', colors: { accent: '#ff000080' } } });
  assert.equal(hex8.colors.accentSoft, 'rgba(255, 0, 0, 0.13)');

  const named = design.resolve({ design: { preset: 'atelier', colors: { accent: 'tomato', alt: 'steelblue' } } });
  assert.equal(named.colors.accentSoft, 'color-mix(in srgb, tomato 13%, transparent)');
  assert.equal(named.colors.accentLine, 'color-mix(in srgb, tomato 46%, transparent)');
  assert.match(named.colors.accentWash, /color-mix\(in srgb, tomato 9%, transparent\)/);
  assert.match(named.colors.accentWash, /color-mix\(in srgb, tomato 1\.5%, transparent\)/);
  assert.equal(named.colors.altSoft, 'color-mix(in srgb, steelblue 10%, transparent)');
});

test('short hex colors still derive rgba tokens', () => {
  const design = loadDesign();
  const resolved = design.resolve({ design: { preset: 'atelier', colors: { accent: '#f00' } } });
  assert.equal(resolved.colors.accentSoft, 'rgba(255, 0, 0, 0.13)');
});

test('prototype-chain preset names fall back to inference', () => {
  const design = loadDesign();
  for (const preset of ['constructor', 'toString', '__proto__']) {
    const resolved = design.resolve({ product: { name: 'Mirrorless Camera' }, design: { preset } });
    assert.notEqual(resolved.preset, preset);
    assert.equal(resolved.preset, 'atelier');
    assert.equal(typeof resolved.pattern, 'string');
    assert.ok(Object.keys(resolved.colors).length > 10);
  }
});
