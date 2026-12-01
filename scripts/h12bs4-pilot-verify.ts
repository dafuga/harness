import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { seedPackageConfigs } from './h12bs4-pilot-seed';
import map from './h12bs4-pilot-test-map.json';

const testPath = process.argv[2]?.replace(/^\.\//, '');
if (!testPath || process.argv.length !== 3)
	throw new Error('Each pilot module needs one verified test.');
const tests = map as Record<string, { workspace: string; sources: string[] }>;
const rule = tests[testPath];
if (!rule) throw new Error('No pinned preflight test for ' + testPath);
seedPackageConfigs();
const root = process.cwd();
const workspace = resolve(root, rule.workspace);
const test = relative(workspace, resolve(root, testPath));
const coverage = process.env.HARNESS_COMPLETION_LCOV;
const args = [
	'node',
	join(root, 'node_modules/vitest/vitest.mjs'),
	'run',
	test,
	'--maxWorkers',
	'1'
];
if (coverage) {
	args.push(
		'--coverage',
		'--coverage.reporter=lcov',
		'--coverage.reportsDirectory',
		dirname(coverage)
	);
	for (const source of rule.sources)
		args.push('--coverage.include', relative(workspace, resolve(root, source)));
}
const slot = join(root, 'scripts/h12bs4-pilot-check-slot.sh');
const child = Bun.spawnSync(['bash', slot, ...args], {
	cwd: workspace,
	stdout: 'inherit',
	stderr: 'inherit'
});
if (coverage && child.exitCode === 0 && workspace !== root) {
	const report = readFileSync(coverage, 'utf8');
	writeFileSync(
		coverage,
		report.replace(/^SF:(.+)$/gm, (_, path: string) => 'SF:' + resolve(workspace, path.trim()))
	);
}
process.exit(child.exitCode);
