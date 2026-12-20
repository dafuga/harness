import type { VerifyRepo, VerifyOutcome } from './verifyRepo.types';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { VerificationRecord } from '../../src/core/verificationTypes';
import type { ScenarioManifest } from '../../src/core/development-tooling/unitTypes';
import { runCommand, runHarness } from './cli';
import { projectAt, unitProject } from './unitProject';
import { fixtureScenarios, fixtureSources } from './verifyFixture';

export const reviewer = ['--reviewer', 'Reviewer One', '--reason', 'Reviewed fixture change'];
export const reason = [
	'--behavior',
	'Fixture change.',
	'--simplification',
	'Nothing simpler was found.',
	'--simplification-outcome',
	'not-improved',
	'--performance',
	'No hot path is touched.',
	'--performance-outcome',
	'not-applicable'
];
const identity = [
	'-c',
	'user.name=Harness Fixture',
	'-c',
	'user.email=fixture@harness.invalid',
	'-c',
	'commit.gpgsign=false'
];

export function repoAt(root: string): VerifyRepo {
	const project = projectAt(root);
	const git = async (args: string[]) =>
		(await runCommand(['git', ...identity, ...args], root)).stdout.trim();
	const commit = async (message: string) => {
		await git(['add', '-A']);
		await git(['commit', '-q', '-m', message]);
		return git(['rev-parse', 'HEAD']);
	};
	const explainAll = async (range: string[] = []) => {
		await project.harness(['explain', 'add', '--all', ...reason, ...range]);
	};
	return {
		...project,
		git,
		commit,
		explainAll,
		run: (args, env = {}) => projectHarness(root, args, env),
		async verify(args = [], env = {}) {
			const result = await projectHarness(root, ['verify', 'run', '--json', ...args], env);
			const parsed = JSON.parse(result.stdout) as { record: VerificationRecord; directory: string };
			return { exitCode: result.exitCode, stderr: result.stderr, ...parsed };
		},
		async change(path, edit) {
			await project.write(path, edit(await project.read(path)));
			await project.harness(['units', 'index', '--write']);
			await explainAll();
			return commit(`feat: change ${path}`);
		},
		dispose: () => rm(join(root, '..'), { recursive: true, force: true })
	};
}

function projectHarness(root: string, args: string[], env: Record<string, string>) {
	return runHarness(args, root, false, env);
}

/**
 * A prepared fixture whose own verification did not pass. Its repository is kept, with the record
 * that failed, for the caller to inspect or export before the caller disposes of it.
 */
export class PreparationFailed extends Error {
	readonly repo: VerifyRepo;
	readonly outcome: VerifyOutcome;
	constructor(repo: VerifyRepo, outcome: VerifyOutcome) {
		const failures = outcome.record.failures.join('; ') || 'no failure is listed';
		const record = `record ${outcome.record.id} in ${outcome.directory}`;
		super(
			`The prepared baseline did not verify clean (exit ${outcome.exitCode}, ${record}): ${failures}`
		);
		this.name = 'PreparationFailed';
		this.repo = repo;
		this.outcome = outcome;
	}
}

/**
 * A committed fixture whose second commit establishes every baseline, so it verifies clean. It is
 * returned only once that verification has passed; otherwise `PreparationFailed` is thrown, and
 * the repository is left for the caller to dispose. `extend` may add more source before the first
 * commit.
 */
export async function baselineRepo(
	extend?: (repo: VerifyRepo) => Promise<void>
): Promise<VerifyRepo> {
	if (extend || !process.env.VITEST) return prepareRepo(extend);
	const { inject } = await import('vitest');
	const directory = inject('verifiedFixtureDirectory');
	if (!directory) return prepareRepo();
	const seed = join(directory, 'demo');
	if (existsSync(seed)) return cloneRepo(repoAt(seed));
	const repo = await prepareRepo();
	try {
		await publishSeed(directory, seed, repo.root);
		return repo;
	} catch (error) {
		await repo.dispose();
		throw error;
	}
}

/** Concurrent workers can finish together. Publish only a complete copy, never the caller's tree. */
async function publishSeed(directory: string, seed: string, root: string) {
	const staging = await mkdtemp(join(directory, 'staging-'));
	try {
		await cp(root, staging, { recursive: true });
		await rename(staging, seed);
	} catch (error) {
		if (!existsSync(seed)) throw error;
	} finally {
		await rm(staging, { recursive: true, force: true });
	}
}

async function prepareRepo(extend?: (repo: VerifyRepo) => Promise<void>): Promise<VerifyRepo> {
	const project = await unitProject('lib');
	const repo = repoAt(project.root);
	for (const [path, contents] of Object.entries(fixtureSources)) await repo.write(path, contents);
	for (const scenario of fixtureScenarios) {
		await repo.write(`specification/scenarios/${scenario.id}.json`, JSON.stringify(scenario));
	}
	await repo.harness(['units', 'index', '--write']);
	const title = 'specification/units/service.title.json';
	const manifest = await repo.json<{ budgets: object }>(title);
	const performance = [{ workload: 'titles-1k', metric: 'latency-warm-ms', tolerance: 0.05 }];
	await repo.write(
		title,
		JSON.stringify({ ...manifest, budgets: { ...manifest.budgets, performance } })
	);
	await repo.harness(['units', 'index', '--write']);
	await extend?.(repo);
	await repo.git(['init', '-q', '-b', 'main']);
	await repo.commit('feat: fixture');
	await repo.explainAll(['--base', 'none', '--head', 'HEAD']);
	const first = await repo.verify();
	await repo.harness(['budget', 'establish', '--all', '--record', first.record.id, ...reviewer]);
	await repo.commit('chore: establish baselines');
	const prepared = await repo.verify();
	if (prepared.exitCode !== 0 || prepared.record.failures.length > 0)
		throw new PreparationFailed(repo, prepared);
	return repo;
}

/** An independent copy of a prepared repository, including its scratch records. */
export async function cloneRepo(source: VerifyRepo): Promise<VerifyRepo> {
	const parent = await mkdtemp(join(tmpdir(), 'harness-verify-'));
	await cp(source.root, join(parent, 'demo'), { recursive: true });
	return repoAt(join(parent, 'demo'));
}

export type { VerifyOutcome, VerifyRepo } from './verifyRepo.types';

export function scenarioOf(record: VerificationRecord, id: string) {
	const found = record.scenarios.find((scenario) => scenario.id === id);
	if (!found) throw new Error(`scenario ${id} missing from record`);
	return found;
}

export async function declareLitePageLogic(repo: VerifyRepo): Promise<string> {
	const path = 'specification/scenarios/titles-page.json';
	const scenario = await repo.json<ScenarioManifest>(path);
	const command =
		'test "$TAKE_SCREENSHOT" = "$(if [ "$HARNESS_VERIFY_MODE" = lite ]; then echo 0; else echo 1; fi)"';
	scenario.tests.unshift({ id: 'logic', kind: 'integration', runner: 'command', target: command });
	await repo.write(path, JSON.stringify(scenario));
	return repo.commit('feat: declare a mixed page scenario');
}
