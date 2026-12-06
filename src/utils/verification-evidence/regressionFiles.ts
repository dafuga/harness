// @harness-uid u_rbw2v74wr5
import { EvidenceTreeAdapter } from '../../adapters/verification-evidence/EvidenceTreeAdapter';
import { CommitTreeAdapter } from '../../adapters/git-source-history/CommitTreeAdapter';
import { UnitRegistryRepository } from '../../repositories/verification-evidence/UnitRegistryRepository';
import { pathMatches } from '../../core/development-tooling/unitsConfig';
import { fail } from '../../core/development-tooling/errors';
import type { RegressionRecord } from '../../core/verification-evidence/regressionTypes';

export const testPath = (path: string) =>
	/(^|\/)(test|tests|e2e|fixtures|__tests__|__snapshots__)\//.test(path) ||
	/\.(test|spec)\.[^/]+$/.test(path) ||
	path.startsWith('specification/scenarios/');

const configuration = (path: string) =>
	/(^|\/)(package\.json|bun\.lockb?|[\w.-]*lock\.ya?ml|[\w.-]*\.config\.[^/]+|tsconfig[^/]*\.json|harness\.verify\.json)$/.test(
		path
	);

export const metadata = (path: string) =>
	path.startsWith('specification/loops/') || path.endsWith('.md');

/** Read the complete test corpus, including shared fixtures and runner configuration. */
export async function regressionFiles(
	root: string,
	commit: string,
	tests: string[],
	fixInputs: string[] = []
) {
	if (!tests.length) return fail('Name the strengthened test with --test.');
	const files = await new EvidenceTreeAdapter(root).list(commit);
	validateFixInputs(files, tests, fixInputs);
	const units = await new UnitRegistryRepository(root).read(
		await CommitTreeAdapter.open(root, commit)
	);
	for (const path of tests) {
		if (!files.has(path) || path.startsWith('/') || path.split('/').includes('..'))
			fail(`Regression test ${path} is not a tracked file of this commit.`);
		if (
			!testPath(path) &&
			units.manifests.some((unit) => unit.owns.source.some((source) => pathMatches(path, source)))
		)
			fail(`Product source ${path} cannot be declared as the regression test.`);
	}
	return [...files]
		.filter(([path]) => tests.includes(path) || testPath(path) || configuration(path))
		.sort(([left], [right]) => left.localeCompare(right))
		.map(([path, hash]) => ({ path, hash }));
}

function validateFixInputs(files: Map<string, string>, tests: string[], fixInputs: string[]) {
	for (const path of fixInputs) {
		if (
			!files.has(path) ||
			!configuration(path) ||
			testPath(path) ||
			tests.includes(path) ||
			path === 'harness.verify.json'
		)
			fail(
				`Fix input ${path} must be tracked build or runner configuration outside the regression tests and Harness verification manifest.`
			);
	}
}

/** Compare every path and every blob outside the scope pinned by the red record. */
export function sameRegressionInputs(
	red: RegressionRecord['inputs'],
	green: RegressionRecord['inputs'],
	fixInputs: string[] = []
): boolean {
	return (
		red.length === green.length &&
		red.every(
			({ path, hash }, index) =>
				path === green[index].path && (hash === green[index].hash || fixInputs.includes(path))
		)
	);
}

/** A descendant fix must change product code or declared configuration and preserve frozen inputs. */
export async function regressionFixCommit(
	root: string,
	commit: string,
	red: RegressionRecord
): Promise<void> {
	const tree = new EvidenceTreeAdapter(root);
	if (commit === red.source.commit || !(await tree.contains(commit, red.source.commit)))
		fail('Record a separate fix commit descended from the failing-test commit.');
	const inputs = await regressionFiles(root, commit, red.tests, red.fixInputs);
	if (!sameRegressionInputs(red.inputs, inputs, red.fixInputs))
		fail('The regression tests, fixtures and runner configuration must remain unchanged.');
	const changed = (await tree.git.run(['diff', '--name-only', '-z', `${commit}^`, commit]))
		.split('\0')
		.filter(Boolean);
	if (
		!changed.some(
			(path) =>
				red.fixInputs?.includes(path) === true ||
				(!testPath(path) && !metadata(path) && !configuration(path))
		)
	)
		fail('The separate fix commit must change product code or a declared fix input.');
}

export { regressionTestCommit } from '../../workflows/verification-evidence/record-regression/regressionFiles';
