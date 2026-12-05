import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Marked } from 'marked';
import { describe, expect, test } from 'vitest';
import { planTarget } from '../../../src/commands/development-tooling/build-command/designPlanModes';
import { planNewColourRoles } from '../../../src/commands/development-tooling/build-command/planReviewColours';
import { postPlanReview } from '../../../src/commands/development-tooling/build-command/planReviewPost';
import { planReviewQuestion } from '../../../src/commands/development-tooling/build-command/planReviewRecord';
import { planReviewTable } from '../../../src/commands/development-tooling/build-command/planReviewTable';
import { publishedBuildPlan } from '../../../src/commands/development-tooling/build-command/publishedBuildPlan';
import { collectTrackerAttachments } from '../../../src/services/projects-sessions/tracker-ask-attachments/collectTrackerAttachments';
import { withTempRepo } from '../../support/temporary';
import { folder, marks, planResult, reviewItem, reviewedPlan, seedPlan } from './planApprovalFixture';

const partRowsPayload = {
	parts: [
		{
			part: 'Pill',
			colours: [
				{ use: 'text', colour: 'rgb(1, 2, 3)', token: '--hx-color-text' },
				{
					use: 'background',
					colour: 'rgb(171, 205, 239)',
					design: '--custom-surface',
					nearest: { token: '--hx-color-surface', colour: 'rgb(170, 200, 240)' }
				}
			]
		}
	]
};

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
	});

	test('lists new colour roles or why they were not read', () => {
		const plan = { ...planResult('HubListsPage'), folder: folder('HubListsPage') };
		const withRoles = planReviewTable(plan, marks('HubListsPage'), {
			roles: [
				{
					use: 'background',
					colour: 'rgb(18, 52, 86)',
					design: '--brand-ink',
					nearest: { token: '--hx-color-primary', colour: 'rgb(20, 50, 80)' },
					parts: ['Pill']
				}
			]
		});
		expect(withRoles.markdown).toContain('New colour roles');
		expect(withRoles.markdown).toContain('#123456');
		expect(withRoles.markdown).toContain('--brand-ink');
		expect(withRoles.markdown).toContain('--hx-color-primary');
		expect(withRoles.markdown).toContain('Pill');
		const unread = planReviewTable(plan, marks('HubListsPage'), { error: 'artboard moved' });
		expect(unread.markdown).toContain('New colour roles');
		expect(unread.markdown).toContain('Not read: artboard moved');
	});
});

test('reads new colour roles from saved part-rows.json and attaches them in the posted review', () =>
	withTempRepo(async ({ root, git }) => {
		await seedPlan(root, git, 'HubListsPage');
		const plan = (await publishedBuildPlan(root, 'HubListsPage'))!;
		await writeFile(join(root, plan.folder, 'part-rows.json'), JSON.stringify(partRowsPayload));
		const read = await planNewColourRoles(root, plan);
		expect(read).toEqual({
			roles: [
				{
					use: 'background',
					colour: 'rgb(171, 205, 239)',
					design: '--custom-surface',
					nearest: { token: '--hx-color-surface', colour: 'rgb(170, 200, 240)' },
					parts: ['Pill']
				}
			]
		});
		const calls: string[][] = [];
		await postPlanReview(root, plan, {
			marks: marks('HubListsPage'),
			call: async (args) => {
				calls.push(args);
				if (args[0] === 'check') return JSON.stringify({ open: [], ignored: [] });
				if (args[0] === 'add')
					return JSON.stringify({ id: reviewItem, title: args[1], project: 'harness' });
				return '{}';
			}
		});
		const flag = calls.find((args) => args[0] === 'flag')!;
		const [attachment] = await collectTrackerAttachments({ doc: [flag[flag.indexOf('--doc') + 1]] });
		expect(attachment.markdown).toContain('New colour roles');
		expect(attachment.markdown).toContain('#abcdef');
		expect(attachment.markdown).toContain('--custom-surface');
	}));

test('the posted review flags the pinned question with every crop inlined as an image', () =>
	withTempRepo(async ({ root, git }) => {
		const { commit, calls, question, plan } = await reviewedPlan(root, git, 'HubListsPage');
		const flag = calls.find((args) => args[0] === 'flag')!;
		expect(flag.slice(0, 3)).toEqual(['flag', reviewItem, question]);
		const doc = flag[flag.indexOf('--doc') + 1];
		const review = JSON.parse(await readFile(join(root, plan.folder, 'review.json'), 'utf8'));
		expect(review).toMatchObject({ item: reviewItem, question, commit });
		expect(question).toBe(planReviewQuestion(commit, review.marks));
		expect(question).toMatch(/^Review the plan \([0-9a-f]{12}\)\?$/);
		const [attachment] = await collectTrackerAttachments({ doc: [doc] });
		const images = attachment.images ?? {};
		expect(Object.keys(images).sort()).toEqual(
			['artboard-0.png', 'main-0.png', 'shared-0.png', 'shared-1.png'].sort()
		);
		for (const image of Object.values(images)) {
			expect(image).toMatch(/^data:image\/png;base64,/);
			expect(image.length).toBeLessThan(60_000);
			expect(Buffer.from(image.split(',')[1], 'base64').readUInt32BE(16)).toBe(240);
		}
		const html = new Marked({ gfm: true }).parse(attachment.markdown ?? '', { async: false });
		const sources = [...html.matchAll(/<img src="([^"]+)"/g)].map((match) => match[1]);
		expect(sources.length).toBe(4);
		expect(sources.every((source) => Object.hasOwn(images, source))).toBe(true);
		expect(dirname(doc)).not.toContain(plan.folder);
	}));

test('reuses an open review item from project-less check rows and flags with --force', () =>
	withTempRepo(async ({ root, git }) => {
		await seedPlan(root, git, 'HubListsPage');
		const plan = (await publishedBuildPlan(root, 'HubListsPage'))!;
		const calls: { args: string[]; answers?: number[] }[] = [];
		await postPlanReview(root, plan, {
			marks: marks('HubListsPage'),
			call: async (args, answers) => {
				calls.push({ args, answers });
				if (args[0] === 'check')
					return JSON.stringify({
						open: [{ id: reviewItem, title: 'Review plan: HubListsPage' }],
						ignored: []
					});
				if (args[0] === 'show')
					return JSON.stringify({ id: reviewItem, title: 'Review plan: HubListsPage', project: 'harness' });
				return '{}';
			}
		});
		expect(calls[0].answers).toEqual([0, 4, 5]);
		expect(calls.some((c) => c.args[0] === 'add')).toBe(false);
		expect(calls.find((c) => c.args[0] === 'flag')?.args).toContain('--force');
	}));

test('refuses an ignored review item from project-less check rows', () =>
	withTempRepo(async ({ root, git }) => {
		await seedPlan(root, git, 'HubListsPage');
		const plan = (await publishedBuildPlan(root, 'HubListsPage'))!;
		await expect(
			postPlanReview(root, plan, {
				marks: marks('HubListsPage'),
				call: async (args) => {
					if (args[0] === 'check')
						return JSON.stringify({
							open: [],
							ignored: [{ id: 'ign00001', title: 'Review plan: HubListsPage' }]
						});
					if (args[0] === 'show')
						return JSON.stringify({ id: 'ign00001', title: 'Review plan: HubListsPage', project: 'harness' });
					return '{}';
				}
			})
		).rejects.toThrow(/ignored/i);
	}));

test('passes --force and --later past unrelated look-alikes and unlaunches', () =>
	withTempRepo(async ({ root, git }) => {
		await seedPlan(root, git, 'HubListsPage');
		const plan = (await publishedBuildPlan(root, 'HubListsPage'))!;
		const calls: string[][] = [];
		await postPlanReview(root, plan, {
			marks: marks('HubListsPage'),
			call: async (args) => {
				calls.push(args);
				if (args[0] === 'check')
					return JSON.stringify({
						open: [{ id: 'other1', title: 'Review plan: HubHomePage' }],
						ignored: [{ id: 'ign002', title: 'Review plan: HubPlansPage' }]
					});
				if (args[0] === 'add')
					return JSON.stringify({ id: reviewItem, title: args[1], project: 'harness' });
				return '{}';
			}
		});
		const addCall = calls.find((c) => c[0] === 'add')!;
		expect(addCall).toContain('--force');
		expect(addCall).toContain('--later');
		expect(calls).toContainEqual(['unlaunch', reviewItem, '--never']);
		expect(calls.find((c) => c[0] === 'flag')).toContain('--force');
	}));

test('--shared-only refuses --mock so mock runs never touch the live registry or tracker', async () => {
	await expect(
		planTarget('page', 'HubListsPage', { sharedOnly: true, mock: true })
	).rejects.toThrow(/--shared-only.*--mock/i);
});
