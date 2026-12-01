import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import {
	assertionNames,
	unchangedAssertionFailure,
	verifyLockedOperands
} from './contract-pipeline/contractAssertionCases';
import { verifyOwnedCoverage } from './h12bs4-pilot-coverage';
import { seedPackageConfigs } from './h12bs4-pilot-seed';
import map from './h12bs4-pilot-test-map.json';

type Suite = {
	name: string;
	assertionResults: { status: string; fullName: string; failureMessages?: string[] }[];
};
const sourceBase = '065864dfba4acfd8cabf1af6b34ab05503e585af';
type Rule = { workspace: string; sources: string[]; generated?: string };

const paths = process.argv.slice(2).map((path) => path.replace(/^\.\//, ''));
const rule = (map as Record<string, Rule>)[paths[0]];
const expected = rule?.generated ? [paths[0], rule.generated] : [paths[0]];
if (!rule || JSON.stringify(paths) !== JSON.stringify(expected))
	throw new Error('The declared check must run the exact pinned and generated test files.');
const coverage = process.env.HARNESS_COMPLETION_LCOV;
if (!coverage) throw new Error('The quality gate needs the declared check coverage report.');
seedPackageConfigs();
const root = process.cwd();
if (rule.generated) verifyLockedOperands(readFileSync(resolve(root, rule.generated), 'utf8'), rule.generated);
const workspace = resolve(root, rule.workspace);
const testReport = join(dirname(coverage), 'tests.json');
const relativePath = (path: string) => relative(workspace, resolve(root, path));
const args = [
	'node',
	join(root, 'node_modules/vitest/vitest.mjs'),
	'run',
	...paths.map(relativePath),
	'--maxWorkers',
	'1',
	'--reporter=default',
	'--reporter=json',
	'--outputFile',
	testReport,
	'--coverage',
	'--coverage.reporter=lcov',
	'--coverage.reportsDirectory',
	dirname(coverage),
	...rule.sources.flatMap((source) => ['--coverage.include', relativePath(source)])
];
const slot = join(root, 'scripts/h12bs4-pilot-check-slot.sh');
const child = Bun.spawnSync(['bash', slot, ...args], {
	cwd: workspace,
	stdout: 'inherit',
	stderr: 'inherit'
});
if (child.exitCode !== 0) {
	if (rule.generated && existsSync(testReport)) reportUnchangedFailure(rule, testReport, root);
	process.exit(child.exitCode);
}
if (workspace !== root) {
	const report = readFileSync(coverage, 'utf8');
	writeFileSync(
		coverage,
		report.replace(/^SF:(.+)$/gm, (_, path: string) => 'SF:' + resolve(workspace, path.trim()))
	);
}
const suites = JSON.parse(readFileSync(testReport, 'utf8')).testResults as Suite[];
const assertions = suites.flatMap(passingNames);
if (!assertions.length)
	throw new Error('Verification recorded no passing assertion for the assigned test.');
const contractAssertions = rule.generated ? verifyAssertionCases(rule.generated, suites) : [];
const sourceEvidence = verifyOwnedCoverage(root, sourceBase, rule.sources, coverage);
const hashes = Object.fromEntries(
	[...rule.sources, ...paths].map((path) => [
		path,
		createHash('sha256')
			.update(readFileSync(resolve(root, path)))
			.digest('hex')
	])
);
const evidence = join(root, '.cache/harness/h12bs4-test-evidence.json');
mkdirSync(dirname(evidence), { recursive: true });
writeFileSync(
	evidence,
	JSON.stringify({
		test: paths[0],
		tests: paths,
		hashes,
		sourceEvidence,
		assertions,
		contractAssertions
	})
);

function reportUnchangedFailure(rule: Rule, report: string, cwd: string) {
	const source = Bun.spawnSync(
		['git', '--literal-pathspecs', 'diff', '--quiet', sourceBase, '--', ...rule.sources],
		{ cwd }
	);
	if (source.exitCode !== 0) return;
	const names = new Set(assertionNames(readFileSync(rule.generated!, 'utf8')));
	const suites = JSON.parse(readFileSync(report, 'utf8')).testResults as Suite[];
	const suite = suites.find(({ name }) => name === resolve(rule.generated!));
	const failure = suite?.assertionResults.find(
		(test) =>
			test.status === 'failed' &&
			names.has(test.fullName) &&
			test.failureMessages?.some((message) =>
				/AssertionError|expected .+ (?:to be|to equal|to throw|not to)/i.test(message)
			)
	);
	if (failure)
		console.error(
			unchangedAssertionFailure +
				JSON.stringify({
					name: failure.fullName,
					diagnostic: failure.failureMessages!.join('\n').slice(0, 2500)
				})
		);
}

function passingNames(suite: Suite) {
	return suite.assertionResults
		.filter(({ status }) => status === 'passed')
		.map(({ fullName }) => fullName);
}

function verifyAssertionCases(path: string, reports: Suite[]) {
	const text = readFileSync(path, 'utf8');
	const names = assertionNames(text);
	const suite = reports.find(({ name }) => name === resolve(path));
	const passed = new Set(suite ? passingNames(suite) : []);
	const body = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
	const realAssertions = new Set<string>();
	for (const node of body.statements) {
		if (!ts.isExpressionStatement(node) || !ts.isCallExpression(node.expression)) continue;
		const call = node.expression;
		if (!/^(?:test|it)$/.test(call.expression.getText(body))) continue;
		const [name, callback] = call.arguments;
		if (
			name &&
			ts.isStringLiteralLike(name) &&
			callback &&
			/\b(?:expect|assert)[.(]/.test(callback.getText(body))
		)
			realAssertions.add(name.text);
	}
	const absent = names.filter((name) => !passed.has(name) || !realAssertions.has(name));
	if (absent.length) throw new Error('Missing passing contract assertions: ' + absent.join(', '));
	return names;
}
