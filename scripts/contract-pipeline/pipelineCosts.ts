// @harness-uid u_h2cj5iwl23
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PipelineCostEvent, PipelineStageCost } from './pipeline.types';

const REVIEW_STAGES = new Set(['opus-review', 'sonnet-revision']);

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
	const reviewStages: Record<string, PipelineStageCost & { durationMs: number }> = {};
	for (const line of receipts.trim().split('\n')) {
		if (!line.trim()) continue;
		const event: PipelineCostEvent = JSON.parse(line);
		const name = stageName(event);
		if (!name) continue;
		if (REVIEW_STAGES.has(name)) {
			recordReviewEvent(reviewStages, name, event);
			continue;
		}
		recordTimedEvent(stages, name, event);
	}
	const values = Object.values(stages);
	const review = Object.keys(reviewStages).length ? summarizeReviewStage(reviewStages) : undefined;
	const reportedCostUsd =
		values.reduce((sum, stage) => sum + stage.costUsd, 0) + (review?.totalUsd ?? 0);
	const unmeteredCalls =
		values.reduce((sum, stage) => sum + stage.calls - stage.metered, 0) +
		(review?.unmeteredCalls ?? 0);
	const cost: Record<string, unknown> = {
		modules: units.length,
		reportedCostUsd,
		costPerModuleUsd: reportedCostUsd / units.length,
		unmeteredCalls,
		stages
	};
	if (review) cost.reviewStage = review;
	await writeFile(join(out, 'cost.json'), JSON.stringify(cost, null, 2) + '\n', { mode: 0o600 });
}

function stageName(event: PipelineCostEvent): string | undefined {
	if (event.event.startsWith('build-model'))
		return event.buildModel === 'claude-sonnet-5-5' ? 'build-sonnet' : 'build';
	return event.stage;
}

function recordTimedEvent(
	stages: Record<string, PipelineStageCost>,
	name: string,
	event: PipelineCostEvent
): void {
	const data = (stages[name] ??= { calls: 0, metered: 0, costUsd: 0 });
	if (event.event === 'start' || event.event === 'build-model-start') data.calls++;
	if (event.costUsd !== undefined) {
		data.metered++;
		data.costUsd += event.costUsd;
	}
}

function recordReviewEvent(
	stages: Record<string, PipelineStageCost & { durationMs: number }>,
	name: string,
	event: PipelineCostEvent
): void {
	const data = (stages[name] ??= { calls: 0, metered: 0, costUsd: 0, durationMs: 0 });
	if (event.event === 'start') data.calls++;
	if (event.costUsd !== undefined) {
		data.metered++;
		data.costUsd += event.costUsd;
	}
	if (event.durationMs !== undefined) data.durationMs += event.durationMs;
}

function summarizeReviewStage(stages: Record<string, PipelineStageCost & { durationMs: number }>) {
	const values = Object.values(stages);
	const totalUsd = values.reduce((sum, stage) => sum + stage.costUsd, 0);
	const durationMs = values.reduce((sum, stage) => sum + stage.durationMs, 0);
	const unmeteredCalls = values.reduce((sum, stage) => sum + stage.calls - stage.metered, 0);
	return {
		includedInTimedTarget: true,
		durationMs,
		totalUsd,
		opusUsd: stages['opus-review']?.costUsd ?? 0,
		sonnetRevisionUsd: stages['sonnet-revision']?.costUsd ?? 0,
		unmeteredCalls,
		stages
	};
}
