// @harness-uid u_h2cj5iwl23
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ModuleTaskService } from '../../src/services/agents-providers/ModuleTaskService';
import { ModuleTaskWorkerService } from '../../src/services/agents-providers/ModuleTaskWorkerService';
import { TaskQueueContentionError } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { appendEvent } from './pipelineArtifacts';
import { compactTask } from './compactTask';

export async function runCompactBuildCommand(argv: string[] = process.argv.slice(2)): Promise<void> {
	const [directory, width = '32'] = argv;
	const parallel = Number(width);
	if (!directory || !Number.isInteger(parallel) || parallel < 1 || parallel > 50)
		throw new Error('Usage: bun compactBuild.ts <pipeline-output> [workers: 1–50]');
	const out = resolve(directory);
	const { root, run, owned } = await queuedContracts(out);
	const stop = new AbortController();
	const cancel = () => stop.abort(new Error('Compact build interrupted.'));
	process.once('SIGTERM', cancel);
	process.once('SIGINT', cancel);
	const started = performance.now();
	let next = 0;
	let failures = 0;
	try {
		await Promise.all(
			Array.from({ length: Math.min(parallel, owned.length) }, async (_, index) => {
				await Bun.sleep(index * 35);
				while (next < owned.length && !stop.signal.aborted) {
					const task = owned[next++];
					const worker = new ModuleTaskWorkerService(root, compactTask(task, out, 0.4), run.item, {
						allowTaskChecks: true
					});
					const result = await runCompactWorker(
						worker,
						'compact-' + (index + 1),
						task.module.id,
						stop.signal
					).catch(() => ({ status: 'failed' }));
					if (result.status !== 'review') failures++;
					appendEvent(out, {
						event: 'build-result',
						unit: task.module.id,
						status: result.status,
						elapsedMs: Math.round(performance.now() - started)
					});
				}
			})
		);
	} finally {
		process.removeListener('SIGTERM', cancel);
		process.removeListener('SIGINT', cancel);
	}
	if (failures || stop.signal.aborted) process.exitCode = 1;
}

async function queuedContracts(out: string) {
	const run = JSON.parse(await readFile(resolve(out, 'run.json'), 'utf8'));
	const feature = JSON.parse(await readFile(resolve(out, 'feature.json'), 'utf8'));
	const root = process.cwd();
	const service = new ModuleTaskService(root);
	const { tasks } = await service.list();
	const admitted = tasks.filter((task) => task.feature.id === feature.id);
	const units = new Set(run.units);
	if (
		admitted.length !== units.size ||
		admitted.some(
			(task) =>
				!units.delete(task.module.id) ||
				task.sourceCommit !== run.sourceCommit ||
				!task.verificationFiles?.length
		)
	)
		throw new Error('Admit every locked task with its pinned verification files before building.');
	return { root, run, owned: admitted.filter((task) => task.status === 'queued') };
}

async function runCompactWorker(
	worker: ModuleTaskWorkerService,
	id: string,
	unit: string,
	signal: AbortSignal
) {
	for (let attempt = 0; ; attempt++) {
		signal.throwIfAborted();
		try {
			return await worker.once(id, [unit], signal);
		} catch (error) {
			if (!(error instanceof TaskQueueContentionError) || attempt >= 3) throw error;
			await Bun.sleep((attempt + 1) * 200);
		}
	}
}

if (import.meta.main)
	void runCompactBuildCommand().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Compact build failed.');
		process.exitCode = 1;
	});
