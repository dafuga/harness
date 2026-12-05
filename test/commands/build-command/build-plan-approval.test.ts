import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Marked } from 'marked';
import { describe, expect, test } from 'vitest';
import { checkPlanApproval } from '../../../src/commands/development-tooling/build-command/planApprovalGate';
import { planReviewQuestion } from '../../../src/commands/development-tooling/build-command/planReviewRecord';
import { planReviewTable } from '../../../src/commands/development-tooling/build-command/planReviewTable';
import { publishedBuildPlan } from '../../../src/commands/development-tooling/build-command/publishedBuildPlan';
import { resolveTrackerPlanDecision } from '../../../src/commands/development-tooling/build-design-input/resolveTrackerPlanDecision';
import { collectTrackerAttachments } from '../../../src/services/projects-sessions/tracker-ask-attachments/collectTrackerAttachments';
import { withTempRepo } from '../../support/temporary';
import {
	answer,
	cropPng,
	folder,
	marks,
	pilot,
	planResult,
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
		for (const page of ['Reminders', 'WorkDialog', 'Tasks'])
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

describe('the plan review table', () => {
	test('lists shared and new parts first, with a reuse mark and a crop image for each', () => {
		const plan = { ...planResult('HubListsPage'), folder: folder('HubListsPage') };
		const table = planReviewTable(plan, marks('HubListsPage'));
		const rows = table.markdown.split('\n').filter((line) => /^\| (?!Part|---)/.test(line));
		expect(rows.map((row) => row.split('|')[1].trim())).toEqual([
			'Title text',
			'Pill',
			'HubListsPage',
			'Header'
		]);
		expect(rows[0]).toContain('New shared');
		expect(rows[1]).toContain('Reuse Pill');
		expect(rows[3]).toContain('This page only');
		expect(table.images).toEqual(['shared-1.png', 'shared-0.png', 'artboard-0.png', 'main-0.png']);
		expect(table.markdown).toContain('| Part | Image | Reuse | Used by |');
		expect(table.markdown).toContain('![Title text](shared-1.png)');
		expect(table.markdown).not.toMatch(/colour role/i);
	});

	test('the posted review flags the pinned question with every crop inlined as an image', () =>
		withTempRepo(async ({ root, git }) => {
			const { commit, calls, question, plan } = await reviewedPlan(root, git, 'HubListsPage');
			const flag = calls.find((args) => args[0] === 'flag')!;
			expect(flag.slice(0, 3)).toEqual(['flag', reviewItem, question]);
			const doc = flag[flag.indexOf('--doc') + 1];
			const review = JSON.parse(await readFile(join(root, plan.folder, 'review.json'), 'utf8'));
			expect(review).toMatchObject({ item: reviewItem, question, commit });
			// The question is versioned by the published plan and its marks, as the tracker expects.
			expect(question).toBe(planReviewQuestion(commit, review.marks));
			expect(question).toMatch(/^Review the plan \([0-9a-f]{12}\)\?$/);
			// What `tracker flag --doc` sends: the table and each thumbnail beside it, inlined.
			const [attachment] = await collectTrackerAttachments({ doc: [doc] });
			const images = attachment.images ?? {};
			expect(Object.keys(images).sort()).toEqual(
				['artboard-0.png', 'main-0.png', 'shared-0.png', 'shared-1.png'].sort()
			);
			for (const image of Object.values(images)) {
				expect(image).toMatch(/^data:image\/png;base64,/);
				expect(image.length).toBeLessThan(60_000);
				// Shrunk to the review's thumbnail width from crops 800 pixels and more wide.
				expect(Buffer.from(image.split(',')[1], 'base64').readUInt32BE(16)).toBe(240);
			}
			// The chat renderer shows an image only when its src is a key of the document's images.
			const html = new Marked({ gfm: true }).parse(attachment.markdown ?? '', { async: false });
			const sources = [...html.matchAll(/<img src="([^"]+)"/g)].map((match) => match[1]);
			expect(sources.length).toBe(4);
			expect(sources.every((source) => Object.hasOwn(images, source))).toBe(true);
			expect(dirname(doc)).not.toContain(plan.folder);
		}));
});
