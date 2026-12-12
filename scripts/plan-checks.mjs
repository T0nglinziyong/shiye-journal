import {appendFileSync, readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const FALLBACK_TESTS = ['tests/main-navigation.test.js', 'tests/ui-render-regression.test.js'];

export function planChecks(paths, {target = 'dev', testFiles = []} = {}) {
  const changed = [...new Set(paths.filter(Boolean))];
  const deploy = changed.some(path => !(path.endsWith('.md') || path.startsWith('docs/') ||
    path.startsWith('tests/') || path.startsWith('.github/') || path === 'scripts/plan-checks.mjs'));
  if (!changed.length) return {mode: 'full', ui: true, tests: [], deploy: true, reason: 'No changed files were detected'};
  const docsOnly = changed.every(path => path.endsWith('.md') || path.startsWith('docs/'));
  if (docsOnly) return {mode: 'docs', ui: false, tests: [], deploy, reason: 'Documentation only'};
  if (target === 'main') return {mode: 'full', ui: true, tests: [], deploy, reason: 'Production release gate'};

  const focusedPath = path => path.startsWith('src/') || path.startsWith('public/') ||
    /^tests\/[^/]+\.test\.js$/.test(path) || /^tests\/[^/]*browser[^/]*\.mjs$/.test(path) ||
    /^tests\/[^/]*ui[^/]*\.mjs$/.test(path) || path === 'scripts/plan-checks.mjs' ||
    path === 'index.html';
  if (!changed.every(focusedPath))
    return {mode: 'full', ui: true, tests: [], deploy, reason: 'Build, infrastructure or unknown path changed'};

  const changedSource = changed.filter(path => path.startsWith('src/'));
  const availableTests = new Set(testFiles);
  const selected = new Set(changed.filter(path =>
    /^tests\/[^/]+\.test\.js$/.test(path) && availableTests.has(path)));
  if(changed.includes('scripts/plan-checks.mjs'))selected.add('tests/plan-checks.test.js');
  for (const source of changedSource) {
    const stem = source.split('/').at(-1).replace(/\.[^.]+$/, '');
    if (stem === 'app' || stem === 'react-routes') continue;
    for (const test of testFiles) {
      const testName = test.split('/').at(-1);
      if (testName.startsWith(`${stem}.`) || testName.startsWith(`${stem}-`) ||
          testName.startsWith(`${stem}_`)) selected.add(test);
    }
  }
  const ui = changed.some(path => path.startsWith('src/') || path.startsWith('public/') ||
    path === 'index.html' || /^tests\/[^/]+(?:browser|ui)[^/]*\.(?:test\.js|mjs)$/.test(path));
  if (ui && !selected.size) FALLBACK_TESTS.forEach(test => selected.add(test));
  return {mode: 'focused', ui, tests: [...selected].sort(), deploy, reason: 'Dev change-scoped checks'};
}

function main() {
  const [target] = process.argv.slice(2);
  if (!['dev', 'main'].includes(target))
    throw Error('Usage: git diff --name-only BASE HEAD | node scripts/plan-checks.mjs dev|main');
  const paths = readFileSync(0, 'utf8').trim().split('\n');
  const testFiles = readdirSync('tests').filter(name => name.endsWith('.test.js'))
    .map(name => join('tests', name));
  const plan = planChecks(paths, {target, testFiles});
  const output = [
    `check_mode=${plan.mode}`,
    `focused_ui=${plan.ui}`,
    `focused_tests=${plan.tests.join(' ')}`,
    `site_changed=${plan.deploy}`,
    `check_reason=${plan.reason}`,
  ].join('\n') + '\n';
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
  process.stdout.write(output);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
