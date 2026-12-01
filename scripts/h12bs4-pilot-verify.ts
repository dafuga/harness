import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { verifyOwnedCoverage } from './h12bs4-pilot-coverage';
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
if (!coverage) throw new Error('The quality gate needs the declared check coverage report.');
const testReport = join(dirname(coverage), 'tests.json');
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
		'--reporter=default',
		'--reporter=json',
		'--outputFile',
		testReport!,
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
if (coverage && child.exitCode === 0) {
	const assertions = JSON.parse(readFileSync(testReport!, 'utf8')).testResults.flatMap(
		(suite: { assertionResults: { status: string; fullName: string }[] }) =>
			suite.assertionResults
				.filter(({ status }) => status === 'passed')
				.map(({ fullName }) => fullName)
	);
	if (!assertions.length)
		throw new Error('Verification recorded no passing assertion for the assigned test.');
	const sourceEvidence = verifyOwnedCoverage(
		root,
		'065864dfba4acfd8cabf1af6b34ab05503e585af',
		rule.sources,
		coverage
	);
	const sha256 = (path: string) =>
		createHash('sha256')
			.update(readFileSync(resolve(root, path)))
			.digest('hex');
	const hashes = Object.fromEntries(
		[...rule.sources, testPath].map((path) => [path, sha256(path)])
	);
	const evidence = join(root, '.cache/harness/h12bs4-test-evidence.json');
	mkdirSync(dirname(evidence), { recursive: true });
	writeFileSync(
		evidence,
		JSON.stringify({ test: testPath, hashes, sourceEvidence, assertions: assertions.slice(0, 24) })
	);
}
process.exit(child.exitCode);
