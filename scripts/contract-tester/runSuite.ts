// @harness-uid u_d6gnjjhlfo
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BoundModule, CaseResult, NodeCase } from './caseSchema.types';
import { runWorkerProcess, WorkerTimeoutError } from './workerProcess';
import { needsWorkspace } from './workspaceFixture';

export async function runSuite(
	root: string,
	modules: BoundModule[],
	entry: string,
	options: { workers: number; repeat: number; nodeTimeoutMs?: number }
) {
	const jobs = Array.from({ length: options.repeat }, (_, trial) =>
		modules.map((module) => ({ module, trial: trial + 1 }))
	).flat();
	return runParallel(jobs, options.workers, async ({ module, trial }) => ({
		unit: module.unit,
		trial,
		cases: await runNodeModule(module.cases, root, entry, options.nodeTimeoutMs)
	}));
}

function unavailable(test: NodeCase, status: 'invalid' | 'timeout', detail: string): CaseResult {
	return { id: test.id, kind: test.kind, status, detail, ms: 0 };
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
	const { code, output } = await runWorkerProcess({
		root,
		entry,
		flag: '--internal-node-worker',
		input: JSON.stringify(tests),
		directory,
		timeoutMs
	});
	if (code !== 0) throw new Error('Node case worker exited with non-zero status.');
	const result = JSON.parse(output) as CaseResult[];
	if (
		!Array.isArray(result) ||
		result.length !== tests.length ||
		result.some((item, index) => !matchesCase(tests[index], item))
	)
		throw new Error('Unexpected case worker result.');
	return result;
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
