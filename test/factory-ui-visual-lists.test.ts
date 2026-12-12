import { expect, it, vi } from 'vitest';
import { listVisualEntries } from '../src/commands/development-tooling/factory-command/factoryUiVisualLists';
import {
	reviewedVisualEntry,
	visualChecklist
} from '../src/commands/development-tooling/factory-command/factoryRunUiChecklist';

const catalog = vi.hoisted(() => [] as unknown[]);
vi.mock('../src/commands/development-tooling/factory-command/factoryUiVisualCatalog', () => ({
	reviewedVisualCatalog: catalog
}));
catalog.push(...listVisualEntries);

// Only public identity and target pairs. All reviewer requests below are synthetic.
const plans = [
	{
		item: '354k7v',
		name: 'Tasks',
		planCommit: '2446d299ed2c16e7c58bbc7baa188aae1014eaf3',
		planSha256: '33e963686bbffc72f169cc976fb18ec2da862f89840757f7369729a347738012',
		sheetSha256: '9efb30b506d705c592bffe24c7d617fffacf9efcb1ed0f6180d818f21440b60d',
		responsiveSheetSha256: 'fbdc41077de193358097bc58586a968e5c9c39f401edc6f587b87a6e0e52b6d4',
		theme: 'light',
		rows: [
			{
				part: 'tasks-heading-and-scope',
				target: 'packages/hub/src/built/pages/HubTasksPage.svelte'
			},
			{
				part: 'task-cards',
				target: 'packages/hub/src/components/projects-sessions/WorkTaskTile.svelte'
			},
			{
				part: 'SectionHeading',
				target: 'packages/hub/src/built/components/shared-primitives/SectionHeading.svelte'
			},
			{
				part: 'CardFrame',
				target: 'packages/hub/src/built/components/shared-primitives/CardFrame.svelte'
			}
		]
	},
	{
		item: '5t46ch',
		name: 'Projects',
		planCommit: 'a79b5e86ebeffd8ab8df587fec037938212eb54a',
		planSha256: 'fbacc5307f50a5cbb0179ba32330a07334f7b3d9fdd6c8fdd7d55a5ec2faca6e',
		sheetSha256: '8957f7f4b7a3b736e594863c8b0ea9a5f37b9ec4c452ec4d4ffe7e53b77c2f44',
		responsiveSheetSha256: '498945d0b37ef11a68bc3256cfe3b050cb968077d1f0884fabf53886c57ec3ce',
		theme: 'light',
		rows: [
			{ part: 'projects-overview', target: 'packages/hub/src/built/pages/HubProjectsPage.svelte' },
			{
				part: 'project-summaries',
				target: 'packages/hub/src/components/projects-sessions/ProjectSummaryTile.svelte'
			},
			{
				part: 'CardFrame',
				target: 'packages/hub/src/built/components/shared-primitives/CardFrame.svelte'
			},
			{
				part: 'SectionHeading',
				target: 'packages/hub/src/built/components/shared-primitives/SectionHeading.svelte'
			}
		]
	},
	{
		item: 'fgjjp9',
		name: 'Scheduled',
		planCommit: '981f884dfe7682874a4b82de0d8d804f582948a1',
		planSha256: 'bd867c73d275adcd0c30b61761242b910949176f93911769300d3825dc913e96',
		sheetSha256: '2b5d66e0bd82e05a1dd04463d8f7369893d48f0593cf0dc7fca9f71d184c1c0e',
		responsiveSheetSha256: '434c99fcc03c963017760d49b518aaf5bdf20eeaec2bfe14959398179ac1f515',
		theme: 'light',
		rows: [
			{
				part: 'scheduled-overview',
				target: 'packages/hub/src/built/pages/HubScheduledPage.svelte'
			},
			{
				part: 'scheduled-run-tiles',
				target: 'packages/hub/src/components/projects-sessions/ScheduledRunTile.svelte'
			},
			{
				part: 'CardFrame',
				target: 'packages/hub/src/built/components/shared-primitives/CardFrame.svelte'
			}
		]
	}
];

it('registers only the four approved list pages', () => {
	expect(listVisualEntries.map((entry) => entry.name)).toEqual([
		'Agents',
		'Tasks',
		'Projects',
		'Scheduled'
	]);
});

it.each(plans)(
	'binds every $name part to its exact light design',
	({ rows, theme, ...identity }) => {
		const entry = reviewedVisualEntry(identity);
		expect(entry?.theme).toBe(theme);
		expect(entry?.rows.map(({ part, target }) => ({ part, target }))).toEqual(rows);
		for (const key of ['item', 'name', 'planCommit', 'sheetSha256', 'responsiveSheetSha256']) {
			const changed = key === 'planCommit' ? '0'.repeat(40) : '0'.repeat(64);
			expect(() => reviewedVisualEntry({ ...identity, [key]: changed })).toThrow();
		}
		expect(reviewedVisualEntry({ ...identity, planSha256: '0'.repeat(64) })).toBeUndefined();
		expect(() => visualChecklist(identity, [{ ...rows[0], target: rows[1].target }])).toThrow();
	}
);

it.each(plans)(
	'projects only the requested $name component with app proof pending',
	({ rows, theme, ...identity }) => {
		const entry = reviewedVisualEntry(identity)!;
		for (const [index, row] of rows.entries()) {
			const design = { ...identity, theme: 'dark', props: { private: 'private sample' }, rows: [] };
			const result = visualChecklist(design, [
				{ ...row, planSha256: identity.planSha256, componentChecks: ['injected'] }
			]);
			const { componentChecks, appChecks } = entry.rows[index];
			expect(result).toStrictEqual({
				'visual checklist': {
					scope: 'isolated component',
					appAcceptance: 'unobserved',
					rows: [{ ...row, componentChecks, appChecks }]
				}
			});
			expect(componentChecks.length).toBeGreaterThan(0);
			expect(appChecks.length).toBeGreaterThan(0);
			expect(JSON.stringify(result)).not.toMatch(/private sample|injected|theme|planSha256/);
		}
		expect(entry.theme).toBe(theme);
	}
);

it.each(plans)('keeps $name lists, actions and shared props in their own review scopes', (plan) => {
	const { rows } = reviewedVisualEntry(plan)!;
	const [overview, tile] = rows;
	const layout = overview.componentChecks.join(' ');
	for (const word of ['4/2/2', '1440', '768', '390', 'visible', 'zero', 'unavailable', 'forms'])
		expect(layout).toContain(word);
	expect(overview.appChecks.join(' ')).toContain('Chief on phone');
	expect(tile.componentChecks.join(' ')).toMatch(/gold/);
	expect(tile.componentChecks.join(' ')).toContain('forms');
	const frame = rows.find((row) => row.part === 'CardFrame')!;
	for (const field of ['heading', 'count', 'rows', 'title', 'dueLabel', 'sourceLabel'])
		expect(frame.componentChecks.join(' ')).toContain(field);
	expect(frame.componentChecks.join(' ')).not.toMatch(/Open (task|chat|project)/);
});

it.each([
	{
		name: 'Tasks',
		heading: ['across your workspaces', 'Work'],
		card: ['project', 'status'],
		action: 'Open task'
	},
	{
		name: 'Projects',
		heading: ['Shared workspaces and recent activity', 'badge'],
		card: ['initial', 'sharing'],
		action: 'Open project'
	},
	{
		name: 'Scheduled',
		heading: ['Europe/Lisbon', 'All, Tracker and Claude'],
		card: ['Lisbon time', 'recurrence'],
		action: 'Open chat'
	}
])(
	'requires the approved $name content and leaves action verification to the app',
	({ name, heading, card, action }) => {
		const [page, tile] = listVisualEntries.find((entry) => entry.name === name)!.rows;
		for (const word of [name, ...heading]) expect(page.componentChecks.join(' ')).toContain(word);
		for (const word of [...card, action]) expect(tile.componentChecks.join(' ')).toContain(word);
		expect(tile.appChecks.join(' ')).toContain(action);
	}
);
