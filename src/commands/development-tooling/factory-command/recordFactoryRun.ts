// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import {
	FactoryRunLog,
	summarizeFactoryRun,
	type FactoryRunResult,
	type FactoryRunStepReceipt,
	type FactoryRunSummary,
	type FactorySpec
} from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryBuiltStepResult } from './factoryBuild.types';

function headCommit(root: string): string {
	try {
		return execFileSync('git', ['rev-parse', 'HEAD'], {
			cwd: root,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
	} catch {
		return 'uncommitted';
	}
}

function stepReceipt(
	runId: string,
	factory: string,
	step: FactoryBuiltStepResult
): FactoryRunStepReceipt {
	return {
		runId,
		factory,
		key: step.stepId,
		stepId: step.stepId,
		inputsHash: '',
		output: {},
		costUsd: step.costUsd,
		attempts: step.attempts,
		startedAt: step.startedAt,
		finishedAt: step.finishedAt,
		durationMs: step.finishedAt - step.startedAt,
		result: step.status === 'passed' ? 'passed' : 'failed'
	};
}

/**
 * Part 5: append one `runs.jsonl` line for this build (cost, time and status per step,
 * parts never reached are `skipped`) where `harness optimize factory` reads it. Refuses write-failed.
 */
export async function recordFactoryRun(input: {
	root: string;
	spec: FactorySpec;
	mode: 'mock' | 'live';
	steps: FactoryBuiltStepResult[];
}): Promise<FactoryRunSummary> {
	const { root, spec, steps } = input;
	const runId = `build-${Date.now().toString(36)}`;
	const receipts = steps.map((step) => stepReceipt(runId, spec.name, step));
	const result: FactoryRunResult = {
		runId,
		status: steps.every((step) => step.status === 'passed') ? 'passed' : 'failed',
		data: {},
		receipts,
		spentUsd: receipts.reduce((sum, receipt) => sum + receipt.costUsd, 0)
	};
	const summary = summarizeFactoryRun(spec, result, {
		mode: input.mode,
		commit: headCommit(root),
		recordedAt: new Date().toISOString()
	});
	const log = new FactoryRunLog(root, spec.name);
	try {
		await log.append(summary);
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		throw new ExpectedCliError(`write-failed: could not append ${log.path}: ${detail}`);
	}
	return summary;
}
