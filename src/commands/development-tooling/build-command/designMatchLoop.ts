// @harness-uid u_kw7hf3onif
import type { FactoryJsonRecord } from '../factory-command/factoryBuild.types';
import type {
	FactoryRunStepReceipt,
	FactoryRunStepSpec
} from '../factory-command/factoryRun.types';
import {
	resolveDesignMaxRounds,
	resolveDesignTarget
} from '../factory-command/factoryRunUiDesignMatch';
import type { DesignMatchSummary } from '../factory-command/factoryRunUiReferenceCompare.types';
import type { DesignMatchCall } from './designMatchLoop.types';

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function designMatchOf(bag: FactoryJsonRecord): DesignMatchSummary | undefined {
	const review = bag['part-review-result'];
	if (!isRecord(review)) return undefined;
	const summary = review.designMatch;
	if (!isRecord(summary) || !Array.isArray(summary.comparisons)) return undefined;
	if (typeof summary.minMatchPercent !== 'number' || !Number.isFinite(summary.minMatchPercent))
		return undefined;
	return summary as unknown as DesignMatchSummary;
}

function formatPercent(value: number): string {
	return `${Math.round(value * 100) / 100}%`;
}

/** Text diff fed to code-part for every crop still below the design target. */
export function designMatchFeedbackText(
	summary: DesignMatchSummary,
	targetPercent: number
): string {
	const failing = summary.comparisons.filter(
		(c) => !c.passed || c.matchPercent < (c.targetPercent ?? targetPercent)
	);
	const lines = (failing.length ? failing : summary.comparisons).map((c) => {
		const extras = [
			`exactMatch ${c.exactMatch}`,
			c.perceptualMatchPercent !== undefined
				? `perceptualMatch ${formatPercent(c.perceptualMatchPercent)}`
				: undefined,
			c.offsetX !== undefined ? `offsetX ${c.offsetX}` : undefined,
			c.offsetY !== undefined ? `offsetY ${c.offsetY}` : undefined
		].filter(Boolean);
		return `- ${c.cropId}: match ${formatPercent(c.matchPercent)} (target ${formatPercent(c.targetPercent ?? targetPercent)}; ${extras.join(', ')}) reference ${c.referenceFile} sha256 ${c.referenceSha256}${c.reason ? ` — ${c.reason}` : ''}`;
	});
	return [
		`Design match below target ${targetPercent}% after screenshot comparison with the approved prototype crops. Fix these crops in the next ui-part-code:`,
		...lines
	].join('\n');
}

function fixRounds(step: FactoryRunStepSpec): number | undefined {
	const rounds = (step as { fixLoop?: { maxRounds?: unknown } }).fixLoop?.maxRounds;
	return typeof rounds === 'number' && Number.isInteger(rounds) && rounds > 0 ? rounds : undefined;
}

function failedReceipt(
	stepId: string,
	attempts: number,
	error: string,
	errorCode: string
): FactoryRunStepReceipt {
	return { stepId, status: 'failed', attempts, costUsd: 0, outputs: [], error, errorCode };
}

function belowTarget(summary: DesignMatchSummary, targetPercent: number): boolean {
	return !summary.passed || summary.minMatchPercent < targetPercent;
}

function stopOnFailure(
	step: FactoryRunStepSpec,
	outcome: { receipt: FactoryRunStepReceipt }
): boolean {
	return outcome.receipt.status === 'failed' ? step.failurePolicy !== 'continue' : false;
}

function loopOptions(
	bag: FactoryJsonRecord,
	step: FactoryRunStepSpec,
	summary: DesignMatchSummary
): { targetPercent: number; maxRounds: number } {
	return {
		targetPercent: resolveDesignTarget(bag.designTarget ?? summary.targetPercent),
		maxRounds: resolveDesignMaxRounds(bag.designMaxRounds, fixRounds(step))
	};
}

function markRetried(
	outcome: { receipt: FactoryRunStepReceipt },
	summary: DesignMatchSummary,
	targetPercent: number
) {
	if (outcome.receipt.status !== 'failed') return;
	outcome.receipt.status = 'skipped';
	outcome.receipt.error = `retried after design match below ${targetPercent}% (min match ${formatPercent(summary.minMatchPercent)})`;
}

async function retryRound(
	params: DesignMatchCall,
	latest: { receipt: FactoryRunStepReceipt },
	summary: DesignMatchSummary,
	targetPercent: number
) {
	const { bag, runStep } = params;
	markRetried(latest, summary, targetPercent);
	bag['design-match-feedback'] = designMatchFeedbackText(summary, targetPercent);
	const coded = await runStep('code-part');
	if (coded.receipt.status === 'failed') return undefined;
	const tests = await runStep('run-module-unit-tests');
	if (tests.receipt.status === 'failed') return undefined;
	return runStep('test-part-and-eye-review');
}

/**
 * Run `test-part-and-eye-review` and, while any reference crop remains below
 * the design-match target, feed the per-crop diff to `code-part` and repeat
 * code-part -> module tests -> eye review, up to the configured max rounds.
 * Returns `true` when the flow must stop before `land-wave`.
 */
export async function runWithDesignMatchLoop(params: DesignMatchCall): Promise<boolean> {
	const { factoryName, bag, step, receipts } = params;
	const first = await params.runStep(step.id);
	const engaged = factoryName === 'UIBuildFactory' && step.id === 'test-part-and-eye-review';
	if (!engaged) return stopOnFailure(step, first);
	let summary = designMatchOf(bag);
	if (!summary) return stopOnFailure(step, first);
	let options: { targetPercent: number; maxRounds: number };
	try {
		options = loopOptions(bag, step, summary);
	} catch (error) {
		receipts.push(
			failedReceipt(
				step.id,
				1,
				error instanceof Error ? error.message : 'Invalid design-match options.',
				'DESIGN_MATCH_INVALID_INPUT'
			)
		);
		return true;
	}
	const { targetPercent, maxRounds } = options;
	let latest = first;
	for (let round = 1; belowTarget(summary, targetPercent); round += 1) {
		if (round >= maxRounds) {
			receipts.push(
				failedReceipt(
					step.id,
					maxRounds,
					`Design match remained below ${targetPercent}% after ${maxRounds} rounds (min match ${formatPercent(summary.minMatchPercent)}).`,
					'DESIGN_MATCH_BELOW_TARGET'
				)
			);
			return true;
		}
		const retried = await retryRound(params, latest, summary, targetPercent);
		if (!retried) return true;
		latest = retried;
		const next = designMatchOf(bag);
		if (!next) return latest.receipt.status === 'failed';
		summary = next;
	}
	return latest.receipt.status === 'failed';
}
