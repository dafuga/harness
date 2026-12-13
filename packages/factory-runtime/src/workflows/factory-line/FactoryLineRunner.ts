// @harness-uid u_rqeozlznyx
import { FactoryEventBus } from './FactoryEventBus';
import { FactoryLineError } from './FactoryLineError';
import type { FactoryLinePlan, FactoryLineRun } from './factoryLineRun.types';
import { planFactoryLine } from './factoryLinePlan';
import type {
	FactoryLineRunnerOptions,
	FactoryRunHandle,
	FactoryRunRequest,
	FactoryStepGuard
} from './FactoryLineRunner.types';
import { FactoryLineScheduler } from './FactoryLineScheduler';
import { FactorySpendLedger } from './FactorySpendLedger';
import { MemoryFactoryReceiptStore } from './MemoryFactoryReceiptStore';
import { systemFactoryClock } from './systemFactoryClock';

/** Default attempt admission. No hook can grant outside access. */
export const openFactoryStepGuard: FactoryStepGuard = {
	enter: () => ({ allowed: true })
};

/** Runs a validated factory's line in-process: an app or the Harness CLI imports it; there is no service. */
export class FactoryLineRunner {
	private readonly plan: FactoryLinePlan;

	constructor(private readonly options: FactoryLineRunnerOptions) {
		this.options = { ...options, spec: structuredClone(options.spec) };
		this.plan = planFactoryLine(this.options.spec);
	}

	start(request: FactoryRunRequest): FactoryRunHandle {
		const run = this.createRun(request.runId);
		const scheduler = new FactoryLineScheduler(run, this.plan, request.inputs ?? {});
		return {
			runId: request.runId,
			result: scheduler.execute(),
			get actionAudit() {
				return run.actionAudit.slice();
			},
			deliver: (event, payload) => run.events.deliver(event, payload),
			cancel: (reason = 'run cancelled') =>
				run.controller.abort(new FactoryLineError(reason, { cancelled: true }))
		};
	}

	private createRun(runId: string): FactoryLineRun {
		const { options } = this;
		return {
			runId,
			spec: options.spec,
			steps: options.steps,
			callFactory: options.callFactory,
			guard: options.guard ?? openFactoryStepGuard,
			permissions: options.permissions,
			actionAudit: [],
			clock: options.clock ?? systemFactoryClock,
			checks: options.checks ?? {},
			stepTimeoutMs: options.stepTimeoutMs ?? {},
			receipts: options.receipts ?? new MemoryFactoryReceiptStore(),
			ledger: new FactorySpendLedger(options.spec.budget),
			events: new FactoryEventBus(),
			controller: new AbortController()
		};
	}
}
