// @harness-uid u_rqeozlznyx
import { ScriptedFactoryAi } from './ScriptedFactoryAi';
import { FactoryEventBus } from './FactoryEventBus';
import { FactoryLineError } from './FactoryLineError';
import type { FactoryLinePlan, FactoryLineRun } from './factoryLineRun.types';
import { planFactoryLine } from './factoryLinePlan';
import type {
	FactoryLineRunnerOptions,
	FactoryHostReceipt,
	FactoryHostTransport,
	FactoryPlacementAdapter,
	FactoryStepImplementation,
	FactoryStepContext,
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
	private readonly adapters = new Map<string, FactoryPlacementAdapter>();
	private readonly plan: FactoryLinePlan;

	constructor(private readonly options: FactoryLineRunnerOptions) {
		this.options = {
			...options,
			steps: { ...options.steps },
			spec: globalThis.structuredClone(options.spec)
		};
		this.plan = planFactoryLine(this.options.spec);
		for (const adapter of options.placements ?? []) {
			if (this.adapters.has(adapter.placement))
				throw new FactoryLineError('duplicate adapter for "' + adapter.placement + '"');
			this.adapters.set(adapter.placement, adapter);
		}
		this.validateReplay();
		this.validatePlacements();
	}

	private validateReplay(): void {
		const { spec, scriptedAi, placements } = this.options;
		if (scriptedAi && placements)
			throw new FactoryLineError('scripted AI requires local mock execution');
		if (spec.context.environment !== 'mock' || scriptedAi) return;
		const missing = spec.steps.find(
			(step) => step.kind === 'ai' && step.mock.mode === 'scripted-replay'
		);
		if (missing) throw new FactoryLineError('missing scripted AI adapter for ' + missing.id);
	}

	private validatePlacements(): void {
		for (const step of this.options.spec.steps) {
			if (this.options.placements === undefined && step.placement === 'server') {
				if (this.hasServerHandler(step.id, step.kind)) continue;
			}
			if (!this.adapters.has(step.placement))
				throw new FactoryLineError(`no adapter for "${step.placement}" at step "${step.id}"`);
			if (step.placement.startsWith('host:') && step.placementDetails?.mode === 'durable-object')
				throw new FactoryLineError('host placement requires native or docker mode');
		}
	}

	private hasServerHandler(id: string, kind: string): boolean {
		if (kind === 'ai' && this.options.scriptedAi) return true;
		const { steps, callFactory } = this.options;
		return (
			(Object.hasOwn(steps, id) && typeof steps[id] === 'function') ||
			(kind === 'call-factory' && typeof callFactory === 'function')
		);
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

	private bindSteps(runId: string): FactoryLineRunnerOptions['steps'] {
		if (this.options.placements === undefined) return this.options.steps;
		const bound = new Map<string, FactoryStepImplementation>();
		const steps: FactoryLineRunnerOptions['steps'] = Object.create(null);
		for (const { id, placement } of this.plan.steps.values()) {
			const implementation = bound.get(placement) ?? this.adapters.get(placement)!.bind(runId);
			if (typeof implementation !== 'function')
				throw new FactoryLineError(`invalid adapter for "${placement}"`);
			bound.set(placement, implementation);
			steps[id] = implementation;
		}
		return steps;
	}

	private createRun(runId: string): FactoryLineRun {
		const { options } = this;
		const clock = options.clock ?? systemFactoryClock;
		return {
			runId,
			spec: options.spec,
			steps: this.bindSteps(runId),
			callFactory: options.callFactory,
			guard: options.guard ?? openFactoryStepGuard,
			permissions: options.permissions,
			actionAudit: [],
			clock,
			scriptedAi: options.scriptedAi ? new ScriptedFactoryAi(options, clock) : undefined,
			checks: options.checks ?? {},
			stepTimeoutMs: options.stepTimeoutMs ?? {},
			receipts: options.receipts ?? new MemoryFactoryReceiptStore(),
			ledger: new FactorySpendLedger(options.spec.budget),
			events: new FactoryEventBus(),
			controller: new AbortController()
		};
	}
}

export function clientPlacement(
	implementation: FactoryStepImplementation
): FactoryPlacementAdapter {
	return { placement: 'client', bind: () => implementation };
}

export function serverPlacement(bind: FactoryPlacementAdapter['bind']): FactoryPlacementAdapter {
	return { placement: 'server', bind };
}

export function hostPlacement(
	host: string,
	transport: FactoryHostTransport
): FactoryPlacementAdapter {
	return {
		placement: `host:${host}`,
		bind: () => (context) => runOnHost(host, transport, context)
	};
}

async function runOnHost(
	host: string,
	transport: FactoryHostTransport,
	context: FactoryStepContext
) {
	const { signal } = context;
	const call = {
		runId: context.runId,
		step: context.step,
		branchKey: context.branchKey,
		inputs: context.inputs,
		item: context.item,
		branchIndex: context.branchIndex,
		branches: context.branches,
		attempt: context.attempt,
		round: context.round,
		rung: context.rung,
		rungIndex: context.rungIndex,
		feedback: context.feedback
	};
	const mode = call.step.placementDetails?.mode ?? 'native';
	if (mode === 'durable-object') throw new FactoryLineError('unsupported host mode');
	const receipt = await transport.withLease(host, signal, () => {
		signal.throwIfAborted();
		return transport.ssh(host, globalThis.structuredClone({ ...call, mode }), signal);
	});
	validateHostReceipt(receipt, context);
	if (receipt.result === 'failed')
		return { failure: receipt.error ?? 'host step failed', costUsd: receipt.costUsd };
	if (receipt.result !== 'passed') throw new FactoryLineError('invalid host receipt result');
	return { output: receipt.output, costUsd: receipt.costUsd };
}

function validateHostReceipt(receipt: FactoryHostReceipt, call: FactoryStepContext): void {
	if (
		receipt.runId !== call.runId ||
		receipt.branchKey !== call.branchKey ||
		receipt.attempt !== call.attempt ||
		!Number.isFinite(receipt.costUsd ?? 0) ||
		(receipt.costUsd ?? 0) < 0
	) {
		throw new FactoryLineError('invalid host receipt');
	}
}
