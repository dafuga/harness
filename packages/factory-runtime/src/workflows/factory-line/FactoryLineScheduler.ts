// @harness-uid u_hlgwiuzov4
import { FactoryConcurrencyGate } from './FactoryConcurrencyGate';
import { FactoryLineError } from './FactoryLineError';
import type { FactoryBranchTask, FactoryLinePlan, FactoryLineRun } from './factoryLineRun.types';
import { stopsLineOnFailure } from './factoryLinePlan';
import { factoryBranchTasks, mergeStepOutputs } from './factoryBranchTasks';
import { factoryInputsHash } from './factoryInputsHash';
import type {
	FactoryBranchView,
	FactoryDataBag,
	FactoryRunResult,
	FactoryRunStepReceipt
} from './FactoryLineRunner.types';
import { branchView, buildStepReceipt, reusableReceipts } from './factoryStepReceipt';
import { runFactoryStepAttempts } from './runFactoryStepAttempts';
import type { FactoryStep } from '../../validators/factory-spec/FactorySpec.types';

/** Walks one run of a line: each step starts once its upstream steps settle; groups share a gate. */
export class FactoryLineScheduler {
	private readonly settled = new Map<string, Promise<FactoryBranchView[]>>();
	private readonly gates = new Map<string, FactoryConcurrencyGate>();
	private readonly written: FactoryRunStepReceipt[] = [];
	private reusable = new Map<string, FactoryRunStepReceipt>();
	private readonly data: FactoryDataBag;

	constructor(
		private readonly run: FactoryLineRun,
		private readonly plan: FactoryLinePlan,
		inputs: FactoryDataBag
	) {
		this.data = { ...inputs };
	}

	async execute(): Promise<FactoryRunResult> {
		this.reusable = reusableReceipts(await this.run.receipts.read(this.run.runId));
		await Promise.all([...this.plan.steps.keys()].map((id) => this.settle(id)));
		const signal = this.run.controller.signal;
		const status = runStatus(this.run.failure, signal.aborted);
		const error =
			this.run.failure ?? (signal.aborted ? (signal.reason as Error).message : undefined);
		return {
			runId: this.run.runId,
			status,
			data: this.data,
			receipts: this.written,
			spentUsd: this.run.ledger.spentUsd,
			...(error === undefined ? {} : { error })
		};
	}

	private settle(id: string): Promise<FactoryBranchView[]> {
		let pending = this.settled.get(id);
		if (!pending) {
			pending = this.runStep(id);
			this.settled.set(id, pending);
		}
		return pending;
	}

	private async runStep(id: string): Promise<FactoryBranchView[]> {
		const upstream = await Promise.all(
			(this.plan.upstream.get(id) ?? []).map((dep) => this.settle(dep))
		);
		const step = this.plan.steps.get(id)!;
		if (this.run.controller.signal.aborted) return [];
		const group = this.plan.groupOf.get(id);
		const tasks = factoryBranchTasks(step, group, this.data, upstream.flat());
		if (typeof tasks === 'string') return this.fail(step, tasks);
		const views = await Promise.all(tasks.map((task) => this.runBranch(step, task)));
		mergeStepOutputs(step, views, group?.fanOut === 'runtime', this.data);
		const failed = views.find((view) => view.status === 'failed');
		if (failed && stopsLineOnFailure(step)) this.stop(failed.error ?? `step "${id}" failed`);
		return views;
	}

	private fail(step: FactoryStep, error: string): FactoryBranchView[] {
		if (stopsLineOnFailure(step)) this.stop(error);
		return [{ key: step.id, stepId: step.id, status: 'failed', output: {}, error }];
	}

	private stop(error: string): void {
		this.run.failure ??= error;
		this.run.controller.abort(new FactoryLineError(error, { cancelled: true }));
	}

	private async runBranch(step: FactoryStep, task: FactoryBranchTask): Promise<FactoryBranchView> {
		const inputsHash = factoryInputsHash(task.key, task.inputs, task.item);
		const prior = this.reusable.get(task.key);
		if (prior?.inputsHash === inputsHash) {
			this.run.ledger.restore(prior.costUsd);
			this.written.push(prior);
			return branchView(prior);
		}
		const gate = this.gateFor(step);
		const entered = await gate?.acquire(this.run.controller.signal).then(
			() => true,
			() => false
		);
		if (entered === false)
			return { key: task.key, stepId: step.id, status: 'cancelled', output: {} };
		const startedAt = this.run.clock.now();
		const outcome = await runFactoryStepAttempts(this.run, step, task).finally(() =>
			gate?.release()
		);
		const receipt = buildStepReceipt(this.run, step, task, { ...outcome, inputsHash, startedAt });
		await this.run.receipts.write(receipt);
		this.written.push(receipt);
		return branchView(receipt);
	}

	private gateFor(step: FactoryStep): FactoryConcurrencyGate | undefined {
		const group = this.plan.groupOf.get(step.id);
		if (!group) return undefined;
		let gate = this.gates.get(group.id);
		if (!gate) {
			gate = new FactoryConcurrencyGate(Math.max(1, group.concurrencyLimit));
			this.gates.set(group.id, gate);
		}
		return gate;
	}
}

function runStatus(failure: string | undefined, aborted: boolean): FactoryRunResult['status'] {
	if (failure) return 'failed';
	return aborted ? 'cancelled' : 'passed';
}
