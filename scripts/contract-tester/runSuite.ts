// @harness-uid u_d6gnjjhlfo
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BoundCase, BoundModule, CaseResult, NodeCase } from './caseSchema.types';
import { needsWorkspace } from './workspaceFixture';

export async function runSuite(
	root: string,
	modules: BoundModule[],
	entry: string,
	options: { workers: number; repeat: number; nodeOnly: boolean; nodeTimeoutMs?: number }
) {
	const browserSources = new Set(
		modules.flatMap(({ cases }) =>
			cases.flatMap((test) => (test.kind === 'browser' ? [test.target.source] : []))
		)
	);
	const browser =
		!options.nodeOnly && browserSources.size
			? await (await import('./browserRuntime')).startBrowserRuntime(root, [...browserSources])
			: undefined;
	const jobs = Array.from({ length: options.repeat }, (_, trial) =>
		modules.map((module) => ({ module, trial: trial + 1 }))
	).flat();
	try {
		return await runParallel(jobs, options.workers, async ({ module, trial }) => ({
			unit: module.unit,
			trial,
			cases: await runModule(module, {
				root,
				entry,
				browser,
				nodeTimeoutMs: options.nodeTimeoutMs
			})
		}));
	} finally {
		await browser?.close();
	}
}

async function runModule(
	module: BoundModule,
	context: {
		root: string;
		entry: string;
		nodeTimeoutMs?: number;
		browser?: Awaited<ReturnType<typeof import('./browserRuntime').startBrowserRuntime>>;
	}
) {
	const results = new Map<string, CaseResult>();
	const node = module.cases.filter((test): test is NodeCase => test.kind !== 'browser');
	if (node.length) {
		for (const result of await runNodeModule(
			node,
			context.root,
			context.entry,
			context.nodeTimeoutMs
		))
			results.set(result.id, result);
	}
	for (const test of module.cases) {
		if (test.kind === 'browser' && context.browser)
			results.set(test.id, await context.browser.run(test));
	}
	return module.cases.map(
		(test) => results.get(test.id) ?? unavailable(test, 'skipped', 'Browser execution omitted.')
	);
}

function unavailable(
	test: BoundCase,
	status: 'invalid' | 'skipped' | 'timeout',
	detail: string
): CaseResult {
	return { id: test.id, kind: test.kind, status, detail, ms: 0 };
}

class WorkerTimeoutError extends Error {
	constructor(ms: number) {
		super(`Node case worker timed out after ${ms}ms.`);
		this.name = 'TimeoutError';
	}
}

async function runNodeModule(
	tests: NodeCase[],
	root: string,
	entry: string,
	timeoutMs = 15000
): Promise<CaseResult[]> {
	const directory = tests.some(needsWorkspace)
		? await mkdtemp(join(tmpdir(), 'harness-contract-fixture-'))
		: undefined;
	try {
		return await readWorkerResults(tests, { root, entry, directory, timeoutMs });
	} catch (error) {
		if (error instanceof WorkerTimeoutError) {
			return tests.map((test) => unavailable(test, 'timeout', error.message));
		}
		return tests.map((test) =>
			unavailable(test, 'invalid', 'Node case worker failed or wrote unexpected stdout.')
		);
	} finally {
		if (directory) await rm(directory, { force: true, recursive: true });
	}
}

async function readWorkerResults(
	tests: NodeCase[],
	{
		root,
		entry,
		directory,
		timeoutMs
	}: { root: string; entry: string; directory?: string; timeoutMs: number }
): Promise<CaseResult[]> {
	const worker = Bun.spawn(
		[process.execPath, '--no-env-file', entry, '--experimental', '--internal-node-worker'],
		{
			cwd: root,
			env: {
				PATH: '/usr/bin:/bin',
				TZ: 'UTC',
				LC_ALL: 'C',
				GIT_CONFIG_GLOBAL: '/dev/null',
				GIT_CONFIG_NOSYSTEM: '1',
				HARNESS_CONTRACT_TMPDIR: directory
			},
			stdin: new Blob([JSON.stringify(tests)]),
			stdout: 'pipe',
			stderr: 'ignore'
		}
	);
	let timedOut = false;
	const timeout = setTimeout(() => {
		timedOut = true;
		worker.kill('SIGKILL');
	}, timeoutMs);
	try {
		const [code, output] = await Promise.all([worker.exited, new Response(worker.stdout).text()]);
		if (timedOut) throw new WorkerTimeoutError(timeoutMs);
		if (code !== 0) throw new Error('Node case worker exited with non-zero status.');
		const result = JSON.parse(output) as CaseResult[];
		if (
			!Array.isArray(result) ||
			result.length !== tests.length ||
			result.some((item, index) => !matchesCase(tests[index], item))
		)
			throw new Error('Unexpected case worker result.');
		return result;
	} finally {
		clearTimeout(timeout);
	}
}

function matchesCase(test: NodeCase, result: CaseResult): boolean {
	return (
		test.id === result?.id &&
		test.kind === result.kind &&
		['pass', 'fail', 'invalid', 'timeout'].includes(result.status) &&
		Number.isFinite(result.ms) &&
		result.ms >= 0
	);
}

async function runParallel<Input, Output>(
	jobs: Input[],
	limit: number,
	run: (job: Input) => Promise<Output>
) {
	let next = 0;
	const results = new Array<Output>(jobs.length);
	async function lane() {
		while (next < jobs.length) {
			const index = next++;
			results[index] = await run(jobs[index]);
		}
	}
	const settled = await Promise.allSettled(
		Array.from({ length: Math.min(jobs.length, limit) }, lane)
	);
	for (const laneResult of settled) if (laneResult.status === 'rejected') throw laneResult.reason;
	return results;
}
