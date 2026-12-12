// @harness-uid u_3dg2yxddyj
import type {
	FactoryPermissionLimits,
	FactoryStep
} from '../../validators/factory-spec/FactorySpec.types';
import { FactoryLineError } from './FactoryLineError';
import type {
	FactoryActionAudit,
	FactoryActionPlan,
	FactoryActionRequest,
	FactoryActions,
	FactoryGrant,
	FactoryGrantQuery,
	FactoryPermissionRun
} from './FactoryPermissionGuard.types';

/** Only the signal-bound request closure crosses into a step. */
export class FactoryPermissionGuard {
	constructor(
		private readonly run: FactoryPermissionRun,
		private readonly step: FactoryStep,
		private readonly tally: { costUsd: number }
	) {}

	enter(signal: AbortSignal): FactoryActions {
		return Object.freeze({
			request: (request: FactoryActionRequest) => this.request(request, signal)
		});
	}

	private async request(request: FactoryActionRequest, signal: AbortSignal): Promise<unknown> {
		const entry = auditEntry(this.run, this.step, request);
		let plan: FactoryActionPlan | undefined;
		let reserved = 0;
		try {
			requireActive(signal);
			const permission = declaredPermission(this.run, this.step, entry);
			if (!entry.mock) {
				plan = this.plan(entry, permission);
				await this.authorize(plan, entry, signal);
				reserved = entry.costUsd;
			}
			requireActive(signal);
			entry.result = 'allowed';
			entry.reason = entry.mock ? 'MOCK' : 'granted';
		} catch (error) {
			entry.reason = error instanceof FactoryLineError ? error.message : 'permission check failed';
			if (entry.mock) entry.reason = 'MOCK: ' + entry.reason;
		}
		try {
			await this.audit(entry);
			if (entry.result === 'refused') throw new FactoryLineError(entry.reason);
			requireActive(signal);
		} catch (error) {
			this.run.ledger.release(reserved);
			throw error;
		}
		if (!plan) return;
		this.run.ledger.settle(reserved, reserved);
		this.tally.costUsd += reserved;
		return plan.adapter.execute(request.input, signal);
	}

	private plan(
		entry: FactoryActionAudit,
		permissions: FactoryActionPlan['permission'][]
	): FactoryActionPlan {
		const { action, target, factory, environment } = entry;
		const { app, actsFor } = this.run.spec.context;
		const adapter = this.run.permissions?.adapters.find(
			(a) => a.action === action && a.target === target
		);
		if (!adapter) throw new FactoryLineError('no adapter for action and target');
		const scope = adapter.scope;
		const permission = permissions.find((p) => p.scope === scope);
		if (!permission) throw new FactoryLineError('scope not declared');
		const cost = adapter.costUsd;
		if (!Number.isFinite(cost) || cost < 0) throw new FactoryLineError('invalid action cost');
		entry.costUsd = cost;
		return {
			permission,
			adapter,
			query: { app, actsFor, factory, environment, action, scope, target }
		};
	}

	private async authorize(
		plan: FactoryActionPlan,
		entry: FactoryActionAudit,
		signal: AbortSignal
	): Promise<void> {
		const { permissions, ledger, runId } = this.run;
		if (!permissions) throw new FactoryLineError('permission adapters missing');
		const { query, permission, adapter } = plan;
		const grant = await permissions.grants.read({ ...query });
		if (!grant || !matches(query, grant)) throw new FactoryLineError('no matching grant');
		entry.grant = grant.id;
		const limits = strictLimits(permission.limits, grant.limits);
		if (limits.readOnly && adapter.readOnly !== true) throw new FactoryLineError('read-only grant');
		requireActive(signal);
		const costUsd = ledger.reserve(entry.costUsd);
		try {
			const reason = await permissions.counter.consume({
				...query,
				runId,
				limits,
				costUsd,
				time: entry.time
			});
			if (reason !== null) throw new FactoryLineError(reason || 'limit refused');
		} catch (error) {
			ledger.release(costUsd);
			throw error;
		}
	}

	private async audit(entry: FactoryActionAudit): Promise<void> {
		this.run.actionAudit.push(Object.freeze(entry));
		try {
			if (this.run.permissions) await this.run.permissions.audit(entry);
		} catch {
			throw new FactoryLineError('permission audit failed');
		}
	}
}

function declaredPermission(
	run: FactoryPermissionRun,
	step: FactoryStep,
	entry: FactoryActionAudit
) {
	const { action, target, tool } = entry;
	if (typeof target !== 'string' || !target.trim()) throw new FactoryLineError('invalid target');
	let owner = step;
	if (tool !== undefined) {
		const code = run.spec.steps.find((s) => s.id === tool);
		if (step.kind !== 'ai' || !step.ai.tools.includes(tool) || code?.kind !== 'code') {
			throw new FactoryLineError('tool not declared');
		}
		owner = code;
	}
	if (!owner.outsideActions?.includes(action))
		throw new FactoryLineError('action not declared by step');
	const permissions = run.spec.permissions.filter((p) => p.action === action);
	if (!permissions.length) throw new FactoryLineError('permission not declared');
	return permissions;
}

function matches(query: FactoryGrantQuery, grant: FactoryGrant): boolean {
	return (
		Boolean(grant.id) &&
		Object.entries(query).every(([key, value]) => grant[key as keyof FactoryGrantQuery] === value)
	);
}

function strictLimits(
	design: FactoryPermissionLimits,
	granted: FactoryPermissionLimits
): FactoryPermissionLimits {
	const limits: FactoryPermissionLimits = { readOnly: design.readOnly || granted.readOnly };
	for (const key of ['maxPerRun', 'maxPerHour', 'maxPerDay', 'maxSpendUsd'] as const) {
		const a = design[key];
		const b = granted[key];
		if (a === undefined && b === undefined) continue;
		limits[key] = Math.min(bound(a), bound(b));
	}
	return limits;
}

function auditEntry(
	run: FactoryPermissionRun,
	step: FactoryStep,
	{ action, target, tool }: FactoryActionRequest
): FactoryActionAudit {
	const { clock, spec, runId } = run;
	const { environment } = spec.context;
	return {
		time: clock.now(),
		factory: spec.name,
		runId,
		environment,
		step: step.id,
		tool,
		action,
		target,
		grant: null,
		costUsd: 0,
		mock: environment === 'mock',
		result: 'refused',
		reason: 'not granted'
	};
}

function requireActive(signal: AbortSignal): void {
	if (signal.aborted) throw new FactoryLineError('step inactive');
}

function bound(value?: number): number {
	if (value === undefined) return Infinity;
	if (!Number.isFinite(value) || value < 0) throw new FactoryLineError('invalid limit');
	return value;
}
