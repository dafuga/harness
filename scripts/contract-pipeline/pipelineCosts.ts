// @harness-uid u_h2cj5iwl23
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PipelineCostEvent, PipelineStageCost } from './pipeline.types';

export async function writePipelineCosts(out: string): Promise<void> {
	const receipts = await readFile(join(out, 'events.ndjson'), 'utf8').catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code !== 'ENOENT') throw error;
		}
	);
	if (!receipts) return;
	const { units } = JSON.parse(await readFile(join(out, 'run.json'), 'utf8')) as {
		units: string[];
	};
	const stages: Record<string, PipelineStageCost> = {};
	for (const line of receipts.trim().split('\n')) {
		const event: PipelineCostEvent = JSON.parse(line);
		const build = event.event.startsWith('build-model');
		const name = build
			? event.buildModel === 'claude-sonnet-5-5'
				? 'build-sonnet'
				: 'build'
			: event.stage;
		if (!name) continue;
		const data = (stages[name] ??= { calls: 0, metered: 0, costUsd: 0 });
		if (event.event === 'start' || event.event === 'build-model-start') data.calls++;
		if (event.costUsd !== undefined) {
			data.metered++;
			data.costUsd += event.costUsd;
		}
	}
	const values = Object.values(stages);
	const reportedCostUsd = values.reduce((sum, stage) => sum + stage.costUsd, 0);
	const unmeteredCalls = values.reduce((sum, stage) => sum + stage.calls - stage.metered, 0);
	const cost = {
		modules: units.length,
		reportedCostUsd,
		costPerModuleUsd: reportedCostUsd / units.length,
		unmeteredCalls,
		stages
	};
	await writeFile(join(out, 'cost.json'), JSON.stringify(cost, null, 2) + '\n', { mode: 0o600 });
}
