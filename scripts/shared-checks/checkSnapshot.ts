import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { formatCheckFailure } from './checkBatching';
import type { CheckFailure, CheckSnapshot } from './checkExecution.types';
import type { ReleaseRun } from './checkRelease.types';
import { checkGit } from './checkGit';
import { runCheck } from './checkInvocation';
import { installCheckChromium, installCheckDependencies } from './checkPlanning';
import type { CheckObservation, CheckPlan } from './sharedCheck.types';

export function hasPendingBrowserWork(
	plan: CheckPlan,
	satisfied: ReadonlyMap<string, CheckObservation>
): boolean {
	return (
		plan.checks.some((check) => check.browser && !satisfied.has(check.id)) ||
		Boolean(plan.setup?.some((check) => check.browser))
	);
}

/** Install what a fresh checkout needs. Every checkout, including each release shard, runs this. */
export async function prepareSnapshot(
	plan: CheckPlan,
	satisfied: ReadonlyMap<string, CheckObservation>,
	snapshot: CheckSnapshot
): Promise<{ snapshot: CheckSnapshot; failed?: CheckFailure }> {
	// GitHub Actions provisions the locked browser on its isolated runner before starting checks.
	const provisionChromium =
		snapshot.env.GITHUB_ACTIONS !== 'true' &&
		hasPendingBrowserWork(
			{ ...plan, checks: plan.checks.filter((check) => !check.e2eContainer) },
			satisfied
		);
	const ready = provisionChromium
		? {
				...snapshot,
				env: {
					...snapshot.env,
					PLAYWRIGHT_BROWSERS_PATH: join(snapshot.queue.home, 'playwright-browsers')
				}
			}
		: snapshot;
	const setup = [
		...(existsSync(join(snapshot.directory, 'bun.lock')) ? [installCheckDependencies] : []),
		...(provisionChromium ? [installCheckChromium] : []),
		...(plan.setup ?? [])
	];
	for (const check of setup) {
		const result = await runCheck(ready, check);
		snapshot.signal.throwIfAborted();
		if (result.status !== 'passed')
			return { snapshot: ready, failed: formatCheckFailure(check, result) };
		checkGit(snapshot.directory, ['diff', '--quiet', 'HEAD', '--']);
	}
	return { snapshot: ready };
}

// Only the unreported prerequisites of one host's release share this closure.
// Capture the successful output before the first shard can change or remove it.
export function kernelPrerequisite(invoke = runCheck): typeof runCheck {
	const files = ['impact-kernel', 'impact-kernel.wasm', 'build.json'];
	const build = async (snapshot: CheckSnapshot, check: CheckPlan['checks'][number]) => {
		const attempt = await invoke(snapshot, check);
		if (attempt.status !== 'passed') return { attempt };
		checkGit(snapshot.directory, ['diff', '--quiet', 'HEAD', '--']);
		const outputs = await Promise.all(
			files.map(async (name) => {
				const file = join(snapshot.directory, 'target/kernel', name);
				const stat = await lstat(file);
				if (!stat.isFile()) throw new Error('Expected regular kernel output');
				return { name, mode: stat.mode & 0o777, bytes: await readFile(file) };
			})
		);
		return { attempt, outputs };
	};
	let first: ReturnType<typeof build> | undefined;
	return async (snapshot, check) => {
		if (
			check.id !== 'build:kernel' ||
			JSON.stringify(check.command) !== JSON.stringify(['bun', 'run', 'build:kernel'])
		)
			return invoke(snapshot, check);
		if (!first) {
			first = build(snapshot, check);
			return (await first).attempt;
		}
		const { attempt, outputs } = await first;
		if (!outputs) return attempt;
		snapshot.signal.throwIfAborted();
		const target = join(snapshot.directory, 'target');
		if (existsSync(target)) return invoke(snapshot, check);
		await mkdir(target);
		await mkdir(join(target, 'kernel'));
		for (const { name, mode, bytes } of outputs) {
			await writeFile(join(target, 'kernel', name), bytes, {
				flag: 'wx',
				mode
			});
		}
		return attempt;
	};
}

// Snapshot setup is serial. Leave later claims available to peers while this host waits for it.
export function limitPendingSetup(run: ReleaseRun): ReleaseRun {
	const { claims } = run;
	if (!claims) return run;
	let preparing = false;
	return {
		...run,
		claims: { ...claims, room: async (running) => !preparing && claims.room(running) },
		open: async (checks, start) => {
			preparing = true;
			let ready = false;
			try {
				await run.open(checks, (snapshot) => {
					ready = true;
					preparing = false;
					return start(snapshot);
				});
			} finally {
				// An older check finishing must not release the next checkout's setup slot.
				if (!ready) preparing = false;
			}
		}
	};
}
