import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FactorySpec } from '../../../packages/factory-runtime/src';
import type { FactoryPlanModelRequest } from '../../../src/commands/development-tooling/factory-command/factoryPlan.types';
import {
	partContractReply,
	runFactoryPlan
} from '../../../src/commands/development-tooling/factory-command/factoryPlanRunner';
import { synthesizeFactoryParts } from '../../../src/commands/development-tooling/factory-command/factoryPlanSynthesis';
import { createFakeAskNotifier } from '../../../src/services/planning-collaboration/factory-review-service/commitAndAsk';
import { recordApproval } from '../../../src/services/planning-collaboration/factory-review-service/recordApproval';
import { loadDoorLockFixture } from './doorLockFixture';
import { git } from './factoryDesignRepo';

export const DOOR_LOCK_DESIGN = 'designs/factories/DoorLock/factory.json';
export const DOOR_LOCK_PLAN = 'output/build-plans/factories/DoorLock/plan.json';

/** Write DoorLock factory.json, commit it and approve that commit like `design factory --approve`. */
export function approveDoorLockDesign(root: string, spec: FactorySpec = loadDoorLockFixture()) {
	mkdirSync(join(root, 'designs/factories/DoorLock'), { recursive: true });
	writeFileSync(join(root, DOOR_LOCK_DESIGN), `${JSON.stringify(spec, null, '\t')}\n`);
	git(root, 'add', DOOR_LOCK_DESIGN);
	git(root, 'commit', '--quiet', '-m', 'chore: design DoorLock');
	return recordApproval(
		{ root, path: DOOR_LOCK_DESIGN, approvalPath: 'designs/factories/DoorLock/approved.json' },
		'HEAD'
	);
}

/** DoorLock with a sixth step that writes the audit entry after the lock moves. */
export function sixStepDoorLock(): FactorySpec {
	const spec = loadDoorLockFixture();
	const last = spec.steps[spec.steps.length - 1];
	spec.steps.push({
		...last,
		id: 'write-audit',
		summary: 'Write the lock decision to the audit log.',
		inputs: ['auditId', 'reason'],
		outputs: ['auditWritten'],
		after: ['actuate-lock'],
		outsideActions: undefined,
		failurePolicy: 'continue',
		mock: { mode: 'fixture', fixture: 'audit-written', refusePaidCalls: true }
	});
	spec.flows[0].steps.push('write-audit');
	return spec;
}

/** Fake plan model on the live caller path: replies with `reply(request)` and counts overlap. */
export function scriptedPlanCaller(reply: (request: FactoryPlanModelRequest) => unknown) {
	const calls: FactoryPlanModelRequest[] = [];
	const stats = { inFlight: 0, maxInFlight: 0 };
	const caller = async (request: FactoryPlanModelRequest) => {
		calls.push(request);
		stats.inFlight += 1;
		stats.maxInFlight = Math.max(stats.maxInFlight, stats.inFlight);
		await new Promise((done) => setTimeout(done, 5));
		stats.inFlight -= 1;
		return { model: request.model, costUsd: 0.01, data: reply(request) };
	};
	return { calls, stats, caller };
}

/** Live-path plan run whose fake model replies `edit(valid reply)` for each part of `spec`. */
export function livePlan(
	root: string,
	edit: (reply: Record<string, unknown>) => unknown = (reply) => reply,
	spec: FactorySpec = loadDoorLockFixture()
) {
	const parts = synthesizeFactoryParts(spec);
	const scripted = scriptedPlanCaller((request) => {
		const part = parts.find((candidate) => candidate.unitId === request.unitId)!;
		return edit(partContractReply(part));
	});
	const run = runFactoryPlan('DoorLock', {
		root,
		skipPngRender: true,
		item: 'it-980',
		notifier: createFakeAskNotifier(),
		modelCaller: scripted.caller
	});
	return { run, scripted };
}
