// @harness-uid u_r7ckjrfetw
import { execFileSync } from 'node:child_process';
import {
	factoryChangeLabel,
	FactoryLessons,
	FactoryOptimizationLedger,
	type FactoryOptimizationEntry,
	type FactoryOptimizationVerdict,
	type FactorySpec,
	type FactoryStepMetrics,
	type FactoryStepPick
} from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';
import {
	createFakePrRunner,
	openFactoryPr
} from '../../../services/development-tooling/factory-pr-service/openFactoryPr';
import type {
	FactoryPrResult,
	FactoryPrRunner
} from '../../../services/development-tooling/factory-pr-service/openFactoryPr.types';

interface RecordInput {
	root: string;
	spec: FactorySpec;
	pick: FactoryStepPick;
	before: FactoryStepMetrics;
	after: FactoryStepMetrics;
	verdict: FactoryOptimizationVerdict;
	prRunner?: FactoryPrRunner;
}

function headCommit(root: string): string {
	try {
		const args = ['rev-parse', 'HEAD'];
		return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
	} catch {
		return 'uncommitted';
	}
}

async function append(path: string, write: () => Promise<void>): Promise<void> {
	try {
		await write();
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		throw new ExpectedCliError(`write-failed: could not append ${path}: ${detail}`);
	}
}

/** The model change a kept trial asks for: printed under mock (v1), opened as a PR otherwise. */
function openModelPr(input: RecordInput, label: string): Promise<FactoryPrResult> {
	const { spec, pick } = input;
	const file = `designs/factories/${spec.name}/factory.json`;
	const body = [
		`Optimizer pass kept ${label}.`,
		`Change in ${file}: step ${pick.stepId} ai.model ${pick.to.model}, ai.effort ${pick.to.effort}.`,
		`Verdict: ${input.verdict.reason}.`,
		'MOCK: trial cost and time are fixture figures, not measured runs.'
	].join('\n');
	return openFactoryPr({
		root: input.root,
		files: [file],
		branch: `optimize/${spec.name}-${pick.stepId}`,
		title: `chore: optimize ${spec.name} ${pick.stepId} to ${pick.to.model} ${pick.to.effort}`,
		body,
		runner: input.prRunner ?? createFakePrRunner(''),
		mock: true
	});
}

/**
 * Part 5: append one ledger line and one LESSONS.md line for this pass; a kept change also
 * gives the one PR changing the step's model in factory.json (v1 mock: printed, none opened,
 * factory.json untouched). Refuses write-failed.
 */
export async function recordFactoryOptimization(
	input: RecordInput
): Promise<{ entry: FactoryOptimizationEntry; lesson: string; pr?: FactoryPrResult }> {
	const { root, spec, pick, verdict } = input;
	const decision = verdict.keep ? 'kept' : 'reverted';
	const entry: FactoryOptimizationEntry = {
		factory: spec.name,
		stepId: pick.stepId,
		from: pick.from,
		to: pick.to,
		before: input.before,
		after: input.after,
		decision,
		reason: verdict.reason,
		mode: 'mock',
		commit: headCommit(root),
		recordedAt: new Date().toISOString()
	};
	const label = factoryChangeLabel(spec.name, pick.stepId, pick.from, pick.to);
	const lesson = `${label} ${decision} (mock): ${verdict.reason}`;
	const ledger = new FactoryOptimizationLedger(root, spec.name);
	await append(ledger.path, () => ledger.append(entry));
	const lessons = new FactoryLessons(root);
	await append(lessons.path, () => lessons.append(lesson));
	if (!verdict.keep) return { entry, lesson };
	return { entry, lesson, pr: await openModelPr(input, label) };
}
