import { afterEach, expect, it } from 'vitest';
import {
	readApprovedFactoryPlan,
	runFactoryPlan
} from '../src/commands/development-tooling/factory-command/factoryPlanRunner';
import { createFakeAskNotifier } from '../src/services/planning-collaboration/factory-review-service/commitAndAsk';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';
import { DOOR_LOCK_PLAN, approveDoorLockDesign } from './support/factories/factoryPlanRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

it('with --approver coordinator, approves the self-checked plan and notes it instead of asking', async () => {
	const root = repos.make('factory-plan-coordinator-');
	approveDoorLockDesign(root);
	const notifier = createFakeAskNotifier();
	const receipt = await runFactoryPlan('DoorLock', {
		root,
		mock: true,
		skipPngRender: true,
		item: 'it0980',
		approver: 'coordinator',
		notifier
	});
	expect(git(root, 'show', '--name-only', '--format=', receipt.ask.commit)).toBe(DOOR_LOCK_PLAN);
	expect(readApprovedFactoryPlan('DoorLock', root).approvalHash).toBe(receipt.approvalHash);
	expect(notifier.sent).toHaveLength(1);
	expect(notifier.sent[0].text).toMatch(/approved by coordinator/i);
	expect(notifier.sent[0].text).not.toMatch(/Review the plan/);
	expect(receipt.ask.approved?.planHash).toBe(receipt.approvalHash);
});

it('without an approver, still asks Chief of Staff and leaves the plan unapproved', async () => {
	const root = repos.make('factory-plan-ask-');
	approveDoorLockDesign(root);
	const receipt = await runFactoryPlan('DoorLock', {
		root,
		mock: true,
		skipPngRender: true,
		item: 'it0980'
	});
	expect(receipt.ask.text).toMatch(/Review the plan/);
	expect(() => readApprovedFactoryPlan('DoorLock', root)).toThrow(/not-approved/);
});
