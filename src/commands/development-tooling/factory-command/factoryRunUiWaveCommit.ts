import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { FactoryJsonRecord as Row } from './factoryBuild.types';
import { readBuildReceiptAtTip, writeBuildReceipt } from './factoryBuildReceipt';
import { readBuildReceipt } from './factoryRunEffects';
import { prepareUiTargets } from './factoryRunUiTargets';

export function requireWave(ok: unknown): asserts ok {
	if (!ok)
		throw Object.assign(new Error('Expected a verified UI build branch and matching evidence'), {
			code: 'E_GIT_PUSH_FAILED'
		});
}

function failEvidence(): never {
	throw Object.assign(new Error('Expected evidence for the generated source'), {
		code: 'MODULE_UNIT_TESTS_FAILED'
	});
}

function testedModule(inputs: Row) {
	const source = inputs['ui-part-code'];
	const item = inputs.item;
	const tests = inputs['module-test-result'] as Row | undefined;
	if (!tests) failEvidence();
	const shaped =
		tests.factory === 'ModuleUnitTestFactory' &&
		tests.status === 'passed' &&
		tests.passed === true &&
		tests.ok === true &&
		tests.costUsd === 0 &&
		tests.paidCalls === 0;
	if (typeof source !== 'string' || typeof item !== 'string' || !shaped) failEvidence();
	return { source, item, tests };
}

function matchingRows(source: string, tests: Row, rows: Row[]) {
	const matches =
		tests.codeSha256 === createHash('sha256').update(source).digest('hex') &&
		typeof tests.planSha256 === 'string' &&
		rows.every((row) => row.planSha256 === tests.planSha256) &&
		isDeepStrictEqual(
			tests.parts,
			rows.map((row) => row.part)
		) &&
		isDeepStrictEqual(tests.paths, [...new Set(rows.map((row) => row.path))]);
	if (!matches) failEvidence();
}

/**
 * Verified landing evidence from this run's bag: the module test result must
 * match the generated bundle digest, the prepared rows, and the pinned plan.
 */
export function uiWaveEvidence(inputs: Row) {
	const { source, item, tests } = testedModule(inputs);
	const raw = inputs['prepared-targets'];
	if (!Array.isArray(raw) || !raw.length) failEvidence();
	const rows = raw as Row[];
	matchingRows(source, tests, rows);
	const parts = tests.parts as string[];
	const paths = tests.paths as string[];
	return {
		item,
		parts,
		paths,
		target: paths[0],
		codeSha256: tests.codeSha256,
		planSha256: tests.planSha256,
		rows: rows.map((row) => ({ part: row.part as string, path: row.path as string }))
	};
}

function git(root: string, args: string[], index?: string, input?: Buffer) {
	const env = {
		...process.env,
		GIT_ALLOW_PROTOCOL: '',
		GIT_NO_LAZY_FETCH: '1',
		...(index ? { GIT_INDEX_FILE: index } : {})
	};
	try {
		return execFileSync(
			'git',
			['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs', ...args],
			{ cwd: root, env, input, stdio: 'pipe', timeout: 10000 }
		)
			.toString()
			.trimEnd();
	} catch {
		throw Object.assign(new Error('Could not commit the verified UI build'), {
			code: 'E_GIT_PUSH_FAILED'
		});
	}
}

function pin(bag: Row) {
	const { item, planCommit, planPath, planSha256, approvedPlan } = bag;
	return {
		item,
		planCommit,
		planPath,
		planSha256,
		approvedPlan,
		buildName: bag.buildName ?? bag.name
	};
}

export function initialTip(root: string, bag: Row) {
	const receipt: Row = readBuildReceiptAtTip(root, { ...pin(bag), resume: true }).receipt;
	const tip: unknown = receipt.commit;
	requireWave(
		typeof tip === 'string' && receipt.status === 'initial' && receipt.resumable === true
	);
	requireWave(git(root, ['rev-list', '--parents', '-1', tip]) === tip + ' ' + bag.planCommit);
	requireWave(git(root, ['diff', '--name-only', String(bag.planCommit), tip]) === 'build.json');
	return tip;
}

const PRIVATE_TEXT =
	/(?:\/(?:Users|home)\/|[\w.+-]+@[\w.-]+\.\w+|\b[\w.-]+\.local\b|https?:\/\/[^\s/]+@|-----BEGIN [^\n]*PRIVATE KEY|\b(?:github_pat_|gh[pousr]_|sk-|xox[baprs]-)[\w-]{10,}|\b(?:password|secret|token|api[_-]?key)\s*[:=]\s*['"][^'"]+)/i;

function checkedFiles(root: string, bag: Row) {
	const evidence = uiWaveEvidence(bag);
	const { receipt } = readBuildReceipt(root, { item: bag.item });
	const targets = prepareUiTargets(root, { ...pin(bag), plan: receipt, targets: [receipt.target] });
	requireWave(isDeepStrictEqual(targets.prepared, bag['prepared-targets']));
	const files: unknown = JSON.parse(String(bag['ui-part-code'])).files;
	requireWave(Array.isArray(files) && files.length === evidence.paths.length);
	const remaining = new Set(evidence.paths);
	return files.map(({ path, content }) => {
		requireWave(
			remaining.delete(path) &&
				typeof content === 'string' &&
				Buffer.from(content).toString() === content
		);
		if (PRIVATE_TEXT.test(content))
			throw Object.assign(new Error('Private content in generated source'), {
				code: 'PRIVACY_VIOLATION'
			});
		return { path: path as string, content };
	});
}

export function commitWave(root: string, bag: Row, parent: string) {
	requireWave(initialTip(root, bag) === parent);
	const files = checkedFiles(root, bag);
	const ref = 'refs/heads/build/' + bag.item;
	requireWave(
		!git(root, ['worktree', 'list', '--porcelain', '-z'])
			.split('\0')
			.includes('branch ' + ref)
	);
	const dir = mkdtempSync(join(tmpdir(), 'ui-build-'));
	const index = join(dir, 'index');
	try {
		git(root, ['read-tree', parent], index);
		for (const { path, content } of files) {
			const blob = git(root, ['hash-object', '-w', '--stdin'], index, Buffer.from(content));
			git(root, ['update-index', '--add', '--cacheinfo', '100644,' + blob + ',' + path], index);
		}
		const tree = git(root, ['write-tree'], index);
		const commit = git(
			root,
			['commit-tree', tree, '-p', parent, '-m', 'feat: land verified UI wave'],
			index
		);
		git(root, ['update-ref', '--no-deref', ref, commit, parent]);
		return commit;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

export async function completeWave(root: string, bag: Row, waveCommit: string) {
	const { receipt: base } = readBuildReceipt(root, { item: bag.item });
	const bench = bag['benchmark-result'] as Row | undefined;
	const benchmark = bench && typeof bench === 'object' ? (bench.benchmark ?? bench) : undefined;
	const receipt = {
		...base,
		status: 'completed',
		resumable: false,
		testFactoryPassed: true,
		waveCommit,
		...(benchmark ? { benchmark } : {})
	};
	const result = await writeBuildReceipt(root, {
		...pin(bag),
		branch: base.branch,
		expectedCommit: waveCommit,
		receipt
	});
	return result.commit;
}
