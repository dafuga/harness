// @harness-uid u_h2cj5iwl23
import { readFile } from 'node:fs/promises';
import { writePipelineCosts } from './pipelineCosts';
import { resolve } from 'node:path';
import { ModuleTaskService } from '../../src/services/agents-providers/ModuleTaskService';
import { compactPool } from './compactPool';
import { assertOpusApproval } from './opusApproval';

export async function runCompactBuildCommand(
	argv: string[] = process.argv.slice(2)
): Promise<void> {
	const [directory, width = '32'] = argv;
	const parallel = Number(width);
	if (!directory || !Number.isInteger(parallel) || parallel < 1 || parallel > 100)
		throw new Error('Usage: bun compactBuild.ts <pipeline-output> [workers: 1–100]');
	const out = resolve(directory);
	await assertOpusApproval(out);
	const { root, run, owned } = await queuedContracts(out);
	const stop = new AbortController();
	const cancel = () => stop.abort(new Error('Compact build interrupted.'));
	process.once('SIGTERM', cancel);
	process.once('SIGINT', cancel);
	const launch = compactPool({ root, out, item: run.item, parallel, signal: stop.signal });
	try {
		const outcomes = await Promise.allSettled(owned.map((task) => launch(task)));
		if (outcomes.some((outcome) => outcome.status === 'rejected' || outcome.value !== 'review'))
			process.exitCode = 1;
	} finally {
		await launch.close();
		process.removeListener('SIGTERM', cancel);
		await writePipelineCosts(out).catch(() =>
			console.error('Unable to write pipeline cost receipts.')
		);
		process.removeListener('SIGINT', cancel);
	}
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

if (import.meta.main)
	void runCompactBuildCommand().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Compact build failed.');
		process.exitCode = 1;
	});
