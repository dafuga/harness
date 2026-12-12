// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryOutsideAdapter,
	FactoryRunFlow,
	FactoryRunStepReceipt,
	FactoryRunStepSpec
} from './factoryRun.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import type { CandidateControl } from './uiCandidateRun.types';

const controls = new WeakMap<FactoryOutsideAdapter, CandidateControl>();
const failures = new WeakMap<FactoryRunStepReceipt, unknown>();
const recovered = new WeakSet<FactoryRunStepReceipt>();
const single = new WeakSet<FactoryRunStepSpec>();
const sequence = ['code-part', 'run-module-unit-tests', 'test-part-and-eye-review'];

export function registerCandidateHost(adapter: FactoryOutsideAdapter, control: CandidateControl) {
	controls.set(adapter, control);
}

export function singleCandidateStep(step: FactoryRunStepSpec) {
	return single.has(step);
}

export function rememberFailure(receipt: FactoryRunStepReceipt, error: unknown) {
	failures.set(receipt, error);
	return receipt;
}

export function unresolved(step: FactoryRunStepReceipt) {
	return step.status === 'failed' && !recovered.has(step);
}

export function clearCandidate(data: Record<string, unknown>) {
	for (const key of [
		'ui-part-code',
		'module-test-result',
		'part-review-result',
		'subFactoryResult'
	])
		delete data[key];
}

function host(cfg: FactoryRunConfig, ctx: FactoryRunContext, flow: FactoryRunFlow) {
	if (cfg.mock || cfg.spec.name !== 'UIBuildFactory' || flow.name !== 'build-approved-ui-page')
		return undefined;
	const start = flow.steps.indexOf(sequence[0]);
	if (
		sequence.some(
			(id, i) => flow.steps[start + i] !== id || flow.steps.lastIndexOf(id) !== start + i
		)
	)
		return undefined;
	const control = controls.get(ctx.outsideAdapter);
	controls.delete(ctx.outsideAdapter);
	return control;
}

async function regularStep(execute: () => Promise<boolean>) {
	return (await execute()) ? ('stop' as const) : ('next' as const);
}

function eligible(control: CandidateControl, receipt: FactoryRunStepReceipt) {
	const feedback = control.refusal(failures.get(receipt));
	if (!feedback || receipt.modelCalls !== 0) return undefined;
	const expected = feedback.stage === 'module' ? sequence[1] : sequence[2];
	return receipt.stepId === expected ? feedback : undefined;
}

function markRecovered(first?: FactoryRunStepReceipt) {
	if (!first) return;
	first.repaired = true;
	recovered.add(first);
}

// Count only dispatched model requests, after validation and reservation on the original ledger.
async function executeCandidate(ctx: FactoryRunContext, execute: () => Promise<boolean>) {
	const caller = ctx.paid.caller;
	let dispatched = false;
	ctx.paid.caller = async (request) => {
		if (dispatched)
			throw Object.assign(Error('Candidate step already called its model.'), {
				code: 'E_CANDIDATE_CALL_LIMIT'
			});
		dispatched = true;
		ctx.tally.modelCalls += 1;
		return caller(request);
	};
	try {
		await execute();
	} finally {
		ctx.paid.caller = caller;
	}
}

/** One bounded rewind in this flow. Receipts, action history and the run ledger remain cumulative. */
function candidateRun(cfg: FactoryRunConfig, ctx: FactoryRunContext, flow: FactoryRunFlow) {
	const control = host(cfg, ctx, flow);
	let firstFailure: FactoryRunStepReceipt | undefined;
	return async (step: FactoryRunStepSpec, execute: () => Promise<boolean>) => {
		if (!control || !sequence.includes(step.id)) return regularStep(execute);
		single.add(step);
		const before = ctx.tally.modelCalls;
		await executeCandidate(ctx, execute);
		const receipt = ctx.receipts.at(-1);
		if (receipt?.stepId !== step.id) throw Error('Missing candidate step receipt.');
		receipt.candidateAttempt = firstFailure ? 2 : 1;
		receipt.modelCalls = ctx.tally.modelCalls - before;
		if (receipt.status === 'passed') {
			if (step.id === sequence[2]) markRecovered(firstFailure);
			return 'next';
		}
		const feedback = eligible(control, receipt);
		if (!feedback) return 'stop';
		receipt.repairFeedback = feedback;
		if (firstFailure) return 'stop';
		firstFailure = receipt;
		clearCandidate(ctx.bag);
		control.replace(feedback);
		return 'repair';
	};
}

function skipped(stepId: string, error?: string): FactoryRunStepReceipt {
	return { stepId, status: 'skipped', attempts: 0, costUsd: 0, outputs: [], error };
}

export async function runCandidateFlow(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	flow: FactoryRunFlow,
	execute: (step: FactoryRunStepSpec) => Promise<boolean>
) {
	let stoppedAt: string | undefined;
	const candidate = candidateRun(cfg, ctx, flow);
	for (let index = 0; index < flow.steps.length; index++) {
		const id = flow.steps[index];
		const step = cfg.spec.steps.find((s) => s.id === id);
		if (!step) throw new ExpectedCliError(`Flow ${flow.name} names unknown step ${id}.`);
		if (stoppedAt) ctx.receipts.push(skipped(id, `not run: ${stoppedAt} stopped the run`));
		else {
			const outcome = await candidate(step, () => execute(step));
			if (outcome === 'repair') index = flow.steps.indexOf('code-part') - 1;
			if (outcome === 'stop') stoppedAt = id;
		}
	}
	for (const step of cfg.spec.steps.filter((s) => !flow.steps.includes(s.id))) {
		ctx.receipts.push(skipped(step.id, `not in flow ${flow.name}`));
	}
	return stoppedAt;
}
