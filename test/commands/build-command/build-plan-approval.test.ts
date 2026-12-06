import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkPlanApproval } from '../../../src/commands/development-tooling/build-command/planApprovalGate';
import { publishedBuildPlan } from '../../../src/commands/development-tooling/build-command/publishedBuildPlan';
import { resolveTrackerPlanDecision } from '../../../src/commands/development-tooling/build-design-input/resolveTrackerPlanDecision';
import { withTempRepo } from '../../support/temporary';
import {
	answer,
	cropPng,
	marks,
	pilot,
	reviewItem,
	reviewedPlan,
	seedPlan
} from './planApprovalFixture';

describe('the plan approval gate', () => {
	test('build refuses a plan that was never sent for review', () =>
		withTempRepo(async ({ root, git }) => {
			await seedPlan(root, git, 'HubListsPage');
			git('add', '.');
			git('commit', '-qm', 'chore: plan without review');
			const plan = (await publishedBuildPlan(root, 'HubListsPage'))!;
			await expect(checkPlanApproval(root, plan, async () => ({}))).rejects.toThrow(
				/never sent for review/
			);
		}));

	test('build refuses an unapproved plan and passes on Daniel Approve', () =>
		withTempRepo(async ({ root, git }) => {
			const { question, plan } = await reviewedPlan(root, git, 'HubListsPage');
			const open = async () => answer(question, 'Approve', 'Daniel', false);
			await expect(checkPlanApproval(root, plan, open)).rejects.toThrow(/not approved/);
			const changes = async () => answer(question, 'Request changes');
			await expect(checkPlanApproval(root, plan, changes)).rejects.toThrow(/not approved/);
			const older = async () => answer('Review the plan (000000000000)?');
			await expect(checkPlanApproval(root, plan, older)).rejects.toThrow(/not approved/);
			for (const by of ['Daniel', 'Daniel via Hub'])
				await expect(
					checkPlanApproval(root, plan, async () => answer(question, 'Approve', by))
				).resolves.toBeUndefined();
		}));
});

describe('the plan approval gate after review', () => {
	test('build refuses a plan or its marks changed after approval', () =>
		withTempRepo(async ({ root, git }) => {
			const { question, plan } = await reviewedPlan(root, git, 'HubListsPage');
			const approved = async () => answer(question);
			await expect(checkPlanApproval(root, plan, approved)).resolves.toBeUndefined();
			const marksFile = join(root, plan.folder, 'shared-components.json');
			await writeFile(marksFile, JSON.stringify({ ...marks('HubListsPage'), marks: [] }));
			await expect(checkPlanApproval(root, plan, approved)).rejects.toThrow(/marks changed/);
			git('checkout', '--', plan.folder);
			await writeFile(join(root, plan.folder, 'shared-0.png'), cropPng(10, 10));
			git('commit', '-qam', 'chore: redraw a crop');
			await expect(checkPlanApproval(root, plan, approved)).rejects.toThrow(/changed since review/);
		}));

	test('build refuses a plan whose design changed', () =>
		withTempRepo(async ({ root, git }) => {
			const { question, plan } = await reviewedPlan(root, git, 'HubListsPage');
			const approved = async () => answer(question);
			const path = join(root, 'designs/pages/HubListsPage.json');
			const design = JSON.parse(await readFile(path, 'utf8'));
			await writeFile(path, JSON.stringify({ ...design, revision: 'b'.repeat(40) }));
			expect(await publishedBuildPlan(root, 'HubListsPage')).toBeUndefined();
			await expect(checkPlanApproval(root, plan, approved)).rejects.toThrow(/design .*changed/);
		}));

	test('the pilot rule is accepted for Tasks and refused for another page', () =>
		withTempRepo(async ({ root, git }) => {
			for (const page of ['Tasks', 'HubListsPage']) {
				const { question, plan } = await reviewedPlan(root, git, page);
				const chief = async () => answer(question, pilot, 'Chief of Staff');
				const checked = checkPlanApproval(root, plan, chief);
				if (page === 'Tasks') await expect(checked).resolves.toBeUndefined();
				else await expect(checked).rejects.toThrow(/not approved/);
			}
		}));
});

describe('resolveTrackerPlanDecision', () => {
	const question = 'Review the plan (0123456789ab)?';
	const decide = (page: string, record: unknown) =>
		resolveTrackerPlanDecision(reviewItem, question, page, async () => record);

	test('accepts the pilot answer for Reminders, WorkDialog and Tasks only', async () => {
		for (const page of [
			'Reminders',
			'WorkDialog',
			'Tasks',
			'HubRemindersPage',
			'HubWorkDialog',
			'HubTasksPage'
		])
			expect(await decide(page, answer(question, pilot, 'Chief of Staff'))).toMatchObject({
				item: reviewItem,
				rule: 'pilot'
			});
		for (const page of ['HubListsPage', 'RemindersPage', 'tasks'])
			expect(await decide(page, answer(question, pilot, 'Chief of Staff'))).toBeNull();
		// The pilot answer only counts from Chief of Staff, and Chief of Staff cannot just Approve.
		expect(await decide('Tasks', answer(question, pilot, 'Some session'))).toBeNull();
		expect(await decide('Tasks', answer(question, 'Approve', 'Chief of Staff'))).toBeNull();
	});

	test('accepts Approve from Daniel on the pinned question only', async () => {
		expect(await decide('HubListsPage', answer(question))).toMatchObject({ rule: 'daniel' });
		expect(await decide('HubListsPage', answer('Review the plan (ffffffffffff)?'))).toBeNull();
		expect(await decide('HubListsPage', { ...answer(question), id: 'other' })).toBeNull();
		expect(await decide('HubListsPage', { ...answer(question), project: 'tracker' })).toBeNull();
	});
});
