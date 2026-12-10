import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FactorySpec } from '../../../packages/factory-runtime/src';
import type {
	FactoryBuildModelRequest,
	FactoryBuildOptions
} from '../../../src/commands/development-tooling/factory-command/factoryBuild.types';
import {
	createFakeIssueOpener,
	createMockBuildCaller,
	runFactoryBuild
} from '../../../src/commands/development-tooling/factory-command/factoryBuildRunner';
import type {
	FactoryPlannedPart,
	FactoryPlanReceipt
} from '../../../src/commands/development-tooling/factory-command/factoryPlan.types';
import {
	approveFactoryPlan,
	runFactoryPlan
} from '../../../src/commands/development-tooling/factory-command/factoryPlanRunner';
import { createFakePrRunner } from '../../../src/services/development-tooling/factory-pr-service/openFactoryPr';
import { loadDoorLockFixture } from './doorLockFixture';
import { approveDoorLockDesign, DOOR_LOCK_PLAN } from './factoryPlanRepo';

/** Approve DoorLock's design, plan it with the mock model and approve that plan commit. */
export async function approvedPlanRepo(root: string, spec: FactorySpec = loadDoorLockFixture()) {
	approveDoorLockDesign(root, spec);
	const plan = await runFactoryPlan('DoorLock', {
		root,
		mock: true,
		skipPngRender: true,
		item: 'it-981'
	});
	approveFactoryPlan('DoorLock', { root, commit: plan.ask.commit });
	return root;
}

/** The approved plan.json of a repo made by `approvedPlanRepo`. */
export function readDoorLockPlan(root: string): FactoryPlanReceipt {
	return JSON.parse(readFileSync(join(root, DOOR_LOCK_PLAN), 'utf8')) as FactoryPlanReceipt;
}

/**
 * Fake build model on the live caller path: `code(request)` may replace the right code
 * (from the --mock fake model) for a part; returning undefined keeps the right code.
 */
export function scriptedBuildCaller(
	root: string,
	code: (request: FactoryBuildModelRequest, attempt: number) => string | undefined = () => undefined
) {
	const right = createMockBuildCaller(readDoorLockPlan(root).parts);
	const calls: FactoryBuildModelRequest[] = [];
	const caller = async (request: FactoryBuildModelRequest) => {
		calls.push(request);
		const attempt = calls.filter((call) => call.unitId === request.unitId).length;
		const replaced = code(request, attempt);
		if (replaced !== undefined)
			return { model: request.model, costUsd: 0.01, data: { code: replaced } };
		const reply = await right(request);
		return { ...reply, costUsd: 0.01 };
	};
	return { calls, caller };
}

/** Live-path build with a scripted model, a fake tracker and a fake gh/git push runner. */
export function liveBuild(
	root: string,
	code?: Parameters<typeof scriptedBuildCaller>[1],
	options: FactoryBuildOptions = {}
) {
	const scripted = scriptedBuildCaller(root, code);
	const issues = createFakeIssueOpener();
	const pr = createFakePrRunner('https://github.com/example/harness/pull/1');
	const run = runFactoryBuild('DoorLock', {
		root,
		modelCaller: scripted.caller,
		issueOpener: issues,
		prRunner: pr,
		...options
	});
	return { run, calls: scripted.calls, issues, pr };
}

/** The pin part with a git:commit permission (plus any `extra` permission rows) and a failing-commit row. */
export function gitCommitPart(pin: FactoryPlannedPart, extra: string[] = []): FactoryPlannedPart {
	const commitFails = {
		id: 'verify-pin:commit-fails',
		lane: 'failure' as const,
		description: 'A failed git commit stops the step.',
		scenario: 'failure' as const,
		checkMode: 'contract' as const,
		inputs: pin.contract.inputs
	};
	return {
		...pin,
		contract: { ...pin.contract, errors: [...pin.contract.errors, 'E_COMMIT_FAILED'] },
		designRowsCovered: [...pin.designRowsCovered, 'permission:git:commit', ...extra],
		judgeRows: [...pin.judgeRows.filter((row) => row.lane !== 'failure'), commitFails]
	};
}
