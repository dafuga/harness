import { expect, test } from 'vitest';
import { postPlanReview } from '../../../src/commands/development-tooling/build-command/planReviewPost';
import { renderPartsSheet } from '../../../src/commands/development-tooling/build-command/planReviewSheet';
import { publishedBuildPlan } from '../../../src/commands/development-tooling/build-command/publishedBuildPlan';
import { withTempRepo } from '../../support/temporary';
import { cropPng, fakeTracker, marks, seedPlan } from './planApprovalFixture';

test('renderPartsSheet returns undefined for an empty part list', () => {
	expect(renderPartsSheet('HubListsPage', [])).toBeUndefined();
});

test('renderPartsSheet renders a valid PNG for page, shared, and layout parts with or without crops', () => {
	const png = renderPartsSheet('HubSettingsPage', [
		{ name: 'HubSettingsPage', group: 'page part', action: 'NEW', crop: cropPng(600, 240) },
		{ name: 'Pill', group: 'shared', action: 'reuse', crop: cropPng(160, 60) },
		{ name: 'Action Button', group: 'shared', action: 'adapt', crop: undefined },
		{ name: 'AppShell', group: 'layout', action: 'reuse', crop: cropPng(800, 400) }
	]);
	expect(png).toBeInstanceOf(Buffer);
	expect(png!.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
	expect(png!.readUInt32BE(16)).toBe(644);
	expect(png!.readUInt32BE(20)).toBeGreaterThan(400);
});

test('refuses to post a plan review gate when no parts sheet can be attached', () =>
	withTempRepo(async ({ root, git }) => {
		await seedPlan(root, git, 'HubListsPage');
		const plan = (await publishedBuildPlan(root, 'HubListsPage'))!;
		const calls: string[][] = [];
		await expect(
			postPlanReview(
				root,
				{ ...plan, main: [], shared: [], layout: [] },
				{ marks: marks('HubListsPage'), call: fakeTracker(calls) }
			)
		).rejects.toThrow(/parts sheet/i);
		expect(calls.some((args) => args[0] === 'flag')).toBe(false);
	}));
