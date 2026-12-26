// @harness-uid u_sbz3zzk4fx
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FactoryRunStepReceipt } from '../../packages/factory-runtime/src';
import { runFactoryPlan } from '../../src/commands/development-tooling/factory-command/factoryPlanRunner';
import {
	createFakeIssueOpener,
	runFactoryBuild
} from '../../src/commands/development-tooling/factory-command/factoryBuildRunner';
import type { FactoryRunModelCaller } from '../../src/commands/development-tooling/factory-command/factoryRun.types';
import type { FactoryPlanModelRequest } from '../../src/commands/development-tooling/factory-command/factoryPlan.types';
import type { FactoryBuildModelRequest } from '../../src/commands/development-tooling/factory-command/factoryBuild.types';
import { createFakePrRunner } from '../../src/services/development-tooling/factory-pr-service/openFactoryPr';
import { createFakeAskNotifier } from '../../src/services/planning-collaboration/factory-review-service/commitAndAsk';
import { factoryRepos } from '../../test/support/factories/factoryDesignRepo';
import { approvedPlanRepo } from '../../test/support/factories/factoryBuildRepo';
import { approveDoorLockDesign } from '../../test/support/factories/factoryPlanRepo';

function assertComplete(
	name: string,
	result: Awaited<ReturnType<typeof runFactoryBuild | typeof runFactoryPlan>>
) {
	if (
		result.factory !== name ||
		('status' in result ? result.status !== 'complete' : !result.coverage.complete)
	)
		throw new Error(name + ' did not complete its fixture');
}

function checkedReceipts(path: string, receipts: FactoryRunStepReceipt[]) {
	const spec = JSON.parse(readFileSync(path, 'utf8'));
	const stepResults = receipts.map((r) => ({
		stepId: r.stepId,
		status: r.result,
		output: r.output
	}));
	if (
		!stepResults.length ||
		stepResults.length !== spec.steps.length ||
		stepResults.some(
			(step, i) =>
				step.status !== 'passed' ||
				step.stepId !== spec.steps[i].id ||
				spec.steps[i].outputs.some((key: string) => !Object.hasOwn(step.output, key))
		)
	)
		throw new Error('Incomplete or inconsistent command factory receipts');
	return stepResults;
}

/** The host-bound lines run their real operations on an isolated approved input. */
export async function runCommandFactoryTarget(target: {
	root: string;
	path: string;
	name: string;
	mock: boolean;
	budgetUsd: number;
	model: string;
	modelCaller: FactoryRunModelCaller;
}) {
	const repos = factoryRepos();
	try {
		const root = repos.make('command-gate-');
		const receipts: FactoryRunStepReceipt[] = [];
		const options = {
			root,
			mock: target.mock,
			model: target.mock ? undefined : target.model,
			budgetUsd: target.mock ? undefined : target.budgetUsd,
			modelCaller: (req: FactoryPlanModelRequest | FactoryBuildModelRequest) =>
				target.modelCaller({ ...req, stepId: req.unitId }),
			onReceipt: (receipt: FactoryRunStepReceipt) => receipts.push(receipt)
		};
		const building = target.name === 'FactoryBuildFactory';
		if (building) await approvedPlanRepo(root);
		else approveDoorLockDesign(root);
		const result = building
			? await runFactoryBuild('DoorLock', {
					...options,
					prRunner: createFakePrRunner(''),
					issueOpener: createFakeIssueOpener()
				})
			: await runFactoryPlan('DoorLock', {
					...options,
					item: 'fixture',
					skipPngRender: true,
					notifier: createFakeAskNotifier()
				});
		assertComplete(target.name, result);
		const stepResults = checkedReceipts(join(target.root, target.path), receipts);
		if (!target.mock && !result.modelCalls.length)
			throw new Error('E_NO_LIVE_CALL: ' + target.name);
		return {
			ok: true,
			stepResults,
			targetOutputs: stepResults.at(-1),
			costUsd: result.costUsd,
			paidCalls: result.paidCalls
		};
	} finally {
		repos.cleanup();
	}
}
