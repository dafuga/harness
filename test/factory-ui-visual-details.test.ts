import { expect, it, vi } from 'vitest';
import { detailVisualEntries } from '../src/commands/development-tooling/factory-command/factoryUiVisualDetails';
import {
	reviewedVisualEntry,
	visualChecklist
} from '../src/commands/development-tooling/factory-command/factoryRunUiChecklist';

// Register only these entries in memory, leaving the integration owner's catalog untouched.
vi.mock('../src/commands/development-tooling/factory-command/factoryUiVisualCatalog', async () => {
	const details =
		await import('../src/commands/development-tooling/factory-command/factoryUiVisualDetails');
	return { reviewedVisualCatalog: details.detailVisualEntries };
});

const frame = ['CardFrame', 'packages/hub/src/built/components/shared-primitives/CardFrame.svelte'];
const plans = [
	{
		pins: {
			item: 'a732d4',
			name: 'TaskDetail',
			planCommit: '67ee9b8e9c3835eb3f71ac94281ae066d4f51c0d',
			planSha256: '86822544045c51d1cf0843b99603be9fc310775d8c30f3e154f20c3eaf2e5448',
			sheetSha256: '24a7ee9a77cbf0f1b62619fb64d24e0e08054503def7e3ac809817870c9fd1b1',
			responsiveSheetSha256: '572851bcdc466987fa54fa110f08dab74e34cbff56f80dac7f54539849f6609c'
		},
		parts: [
			['task-heading', 'packages/hub/src/built/pages/HubTaskDetailPage.svelte'],
			['task-status', 'packages/hub/src/components/projects-sessions/TaskDetailStatus.svelte'],
			frame
		]
	},
	{
		pins: {
			item: 'y7jdbg',
			name: 'Settings',
			planCommit: '8b5e5eec3de1dbd9b9b5b123bb638ce1618d2253',
			planSha256: '22a598de72a44fe52fd074bb1eeb5791d79b003f1469e38981bb902a6add95a5',
			sheetSha256: '0783766e175db40c06d7371482472785fe662fd68382f8ae98c5aff4590df1ab',
			responsiveSheetSha256: 'ae4b764320049005e76e452b28713cfbad2b1f53119d8275ef6bae9e7d398ea1'
		},
		parts: [
			['settings-overview', 'packages/hub/src/built/pages/HubSettingsPage.svelte'],
			[
				'settings-access-cards',
				'packages/hub/src/components/projects-sessions/SettingsAccessTile.svelte'
			],
			frame
		]
	}
];

it('exports exactly the two approved identities and no sample content', () => {
	expect(detailVisualEntries.map((e) => e.item)).toEqual(['a732d4', 'y7jdbg']);
	expect(JSON.stringify(detailVisualEntries)).not.toMatch(
		/Check tablet layout|09:20|Astra|Checking navigation|All nine labels|Light mode|2 devices|4 projects|https?:|\/Users\/|build-approvals|visual-fixture/i
	);
});

for (const { pins, parts } of plans) {
	it(pins.name + ' binds all six pins and the three exact targets', () => {
		const entry = reviewedVisualEntry(pins)!;
		expect(entry).toMatchObject({ ...pins, theme: 'light' });
		expect(entry.rows.map((row) => [row.part, row.target])).toEqual(parts);
		for (const key of [
			'item',
			'name',
			'planCommit',
			'sheetSha256',
			'responsiveSheetSha256'
		] as const) {
			const changed = { ...pins, [key]: '0'.repeat(pins[key].length) };
			expect(() => reviewedVisualEntry(changed)).toThrow('E_UI_VISUAL_CHECKLIST');
		}
		expect(reviewedVisualEntry({ ...pins, planSha256: '0'.repeat(64) })).toBeUndefined();
	});
	it(pins.name + ' projects only the selected row and keeps app acceptance unobserved', () => {
		const design = { ...pins, instructions: ['INJECT'], png: 'PRIVATE', theme: 'dark' };
		for (const [i, [part, target]] of parts.entries()) {
			const row = reviewedVisualEntry(pins)!.rows[i];
			const result = visualChecklist(design, [{ part, target, planSha256: pins.planSha256 }]);
			expect(result).toEqual({
				'visual checklist': {
					scope: 'isolated component',
					appAcceptance: 'unobserved',
					rows: [row]
				}
			});
			expect(JSON.stringify(result)).not.toMatch(/PRIVATE|INJECT|"theme"|planSha256|sheetSha256/);
			expect(row.componentChecks.length).toBeGreaterThan(0);
			expect(row.appChecks.length).toBeGreaterThan(0);
			expect(() => visualChecklist(design, [{ part, target: parts[(i + 1) % 3][1] }])).toThrow(
				'E_UI_VISUAL_CHECKLIST'
			);
		}
	});
	it(pins.name + ' preserves the fixed standalone list and leaves shell checks to the app', () => {
		const rows = reviewedVisualEntry(pins)!.rows;
		expect(rows[2].componentChecks.join(' ')).toMatch(
			/unchanged.*heading.*count.*rows.*title.*dueLabel.*sourceLabel/i
		);
		expect(rows[0].appChecks.join(' ')).toMatch(/Chief of Staff.*Chief on phone/);
		expect(rows[0].appChecks.join(' ')).toContain('HubHome');
	});
}

it('keeps task status in a single card outside CardFrame, tied to the selected task', () => {
	const [heading, status, shared] = reviewedVisualEntry(plans[0].pins)!.rows;
	expect(heading.componentChecks.join(' ')).toMatch(
		/Back to Tasks.*project mark.*title.*status.*wrap/i
	);
	expect(heading.appChecks.join(' ')).toMatch(/restores.*selection/i);
	const body = status.componentChecks.join(' ');
	expect(body).toMatch(
		/single.column.*agent.*Europe\/Lisbon.*current work.*latest.*note.*gold.*Open chat/i
	);
	expect(body).toMatch(/omit.*timestamps.*notes/i);
	expect(body).toMatch(/disable.*unavailable/i);
	expect(status.appChecks.join(' ')).toContain('existing agent chat overlay');
	expect(shared.appChecks.join(' ')).toContain('not mounted on TaskDetail');
});

it('limits Settings v2 to four responsive, data-backed actions with unavailable states', () => {
	const [overview, tile] = reviewedVisualEntry(plans[1].pins)!.rows;
	const page = overview.componentChecks.join(' ');
	expect(page).toMatch(/Your preferences and connected tools.*four.*4\/2\/2/);
	expect(page).toMatch(/no profile.*account.*forms/i);
	expect(overview.appChecks.join(' ')).toContain('HubPersonalWorkspace');
	const body = tile.componentChecks.join(' ');
	expect(body).toMatch(
		/Theme.*Appearance.*Devices.*Manage.*Projects.*Open.*Harness.*macOS.*Mac app.*Download/
	);
	expect(body).toMatch(/current.*theme.*signed-in device count.*visible shared project count/i);
	expect(body).toMatch(/zero.*unavailable.*disable.*download/i);
	expect(tile.appChecks.join(' ')).toContain('existing');
});

it('keeps the same shared target bound to its own page even in a one-part wave', () => {
	const [task, settings] = plans;
	const [part, target] = frame;
	const projected = visualChecklist(settings.pins, [{ part, target }]);
	expect(JSON.stringify(projected)).toContain('Settings grid');
	expect(JSON.stringify(projected)).not.toContain('TaskDetail');
	expect(() =>
		visualChecklist(settings.pins, [{ part, target, planSha256: task.pins.planSha256 }])
	).toThrow('E_UI_VISUAL_CHECKLIST');
});
