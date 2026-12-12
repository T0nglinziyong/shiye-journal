import test from 'node:test';
import assert from 'node:assert/strict';
import {planChecks} from '../scripts/plan-checks.mjs';

const testFiles = ['tests/material-inventory.test.js', 'tests/main-navigation.test.js',
  'tests/ui-render-regression.test.js'];

test('documentation changes skip runtime checks', () => {
  assert.equal(planChecks(['AGENTS.md', 'docs/example.md'], {testFiles}).mode, 'docs');
});

test('dev source changes select relevant tests and a UI smoke', () => {
  const plan = planChecks(['src/material-inventory.js'], {testFiles});
  assert.equal(plan.mode, 'focused');
  assert.equal(plan.ui, true);
  assert.deepEqual(plan.tests, ['tests/material-inventory.test.js']);
});

test('shared route changes still build and smoke the UI', () => {
  const plan = planChecks(['src/react-routes.jsx'], {testFiles});
  assert.equal(plan.mode, 'focused');
  assert.deepEqual(plan.tests, ['tests/main-navigation.test.js', 'tests/ui-render-regression.test.js']);
});

test('deleted test files are not scheduled for focused checks', () => {
  const plan = planChecks(['tests/cutout-background-geometry.test.js', 'src/cutout-editor.js'], {testFiles});
  assert.equal(plan.mode, 'focused');
  assert.deepEqual(plan.tests, ['tests/main-navigation.test.js', 'tests/ui-render-regression.test.js']);
});

test('dev UI acceptance and check planner edits stay focused', () => {
  const plan=planChecks(['src/react-routes.jsx','tests/public-site-ui.mjs',
    'scripts/plan-checks.mjs'],{testFiles});
  assert.equal(plan.mode,'focused');
  assert.equal(plan.ui,true);
  assert.ok(plan.tests.includes('tests/plan-checks.test.js'));
});

test('main and infrastructure changes keep the complete gate', () => {
  assert.equal(planChecks(['src/material-inventory.js'], {target: 'main', testFiles}).mode, 'full');
  assert.equal(planChecks(['package-lock.json'], {testFiles}).mode, 'full');
  assert.equal(planChecks(['.github/workflows/verify.yml'], {testFiles}).mode, 'full');
  assert.equal(planChecks(['tests/some-helper.mjs'], {testFiles}).mode, 'full');
  assert.equal(planChecks([], {testFiles}).mode, 'full');
  assert.equal(planChecks(['.github/workflows/verify.yml'], {target: 'main', testFiles}).deploy, false);
  assert.equal(planChecks(['src/app.js'], {target: 'main', testFiles}).deploy, true);
});
