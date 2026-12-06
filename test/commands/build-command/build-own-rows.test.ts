import { describe, expect, test } from 'vitest';
import {
	extendedReused,
	frameOwnRows,
	isFrameSlotSource,
	reusedArgv
} from '../../../src/commands/development-tooling/build-command/buildOwnRows';
import { partJudgeArgv } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import type { PartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import type { JudgedBuildRows } from '../../../src/commands/development-tooling/build-command/buildPartUses.types';
import type {
	BuildPart,
	TaskBuild
} from '../../../src/commands/development-tooling/build-command/buildTask.types';

const judge = { rows: 'plan/part-rows.json', hash: 'ab12'.repeat(16), out: '/builds/out' };
const files = 'packages/hub/src/components/shared-primitives';

/** One part of the HubHomePage build: the parts it composes, and what the build does with it. */
const part = (name: string, uses: string[], more: Partial<BuildPart> = {}) =>
	({
		...{
			name,
			kind: 'component',
			component: name.replace(/ (.)/g, (_, next) => next.toUpperCase())
		},
		...{ target: `${files}/${name}.svelte`, test: `${files}/${name}.test.ts`, image: null },
		...{ uses, reused: false, stages: [] },
		...more
	}) as BuildPart;

/** Taken from the shared component list as it is: judged before any task, never written here. */
const listed = { existing: {}, registry: { mark: 'reuse-existing', state: 'reuse' } } as const;

const build = (statCard: Partial<BuildPart> = {}) =>
	({
		judge,
		parts: [
			part('Card frame', [], listed),
			part('Label value pair', [], listed),
			part('Stat card', ['Card frame', 'Label value pair'], statCard),
			part('Summary tiles', ['Stat card'], { kind: 'section' }),
			part('Sidebar', [], { kind: 'layout', existing: { match: 'HubListsPage/Sidebar' } }),
			part('HubHomePage', ['Summary tiles', 'Sidebar'], { kind: 'page' })
		]
	}) as unknown as TaskBuild;

/** The parts the tester is told compose a reused component and are judged in full. */
function reusedBy(given: TaskBuild, name: string) {
	const argv = partJudgeArgv(given, given.parts.find((row) => row.name === name)!, judge);
	const at = argv.indexOf('--reused');
	return at < 0 ? undefined : (JSON.parse(argv[at + 1]) as string[]);
}

describe('the check of a component a build reuses as it is', () => {
	test('names every part above it that this build judges in full, nearest first', () => {
		const above = ['Stat card', 'Summary tiles', 'HubHomePage'];
		expect(reusedBy(build(), 'Card frame')).toEqual(above);
		expect(reusedBy(build(), 'Label value pair')).toEqual(above);
	});

	test('a part above that is itself reused or existing is not one that holds its rows', () => {
		const tiles = ['Summary tiles', 'HubHomePage'];
		expect(reusedBy(build(listed), 'Card frame')).toEqual(tiles);
		expect(reusedBy(build({ reused: true }), 'Card frame')).toEqual(tiles);
	});

	test('a part built here, and a layout the plan matched itself, are checked as before', () => {
		expect(reusedBy(build(), 'Stat card')).toBeUndefined();
		expect(reusedBy(build(), 'Summary tiles')).toBeUndefined();
		expect(reusedBy(build(), 'Sidebar')).toBeUndefined();
		// A listed component this build makes itself, or waits for, is not one reused as it is.
		const made = build({ registry: { mark: 'new-shared', state: 'build' } });
		expect(reusedBy(made, 'Stat card')).toBeUndefined();
	});

	test('keeps extendedReused and --reused when an extended part was marked differs, and detects only children snippet slots', () => {
		const failedExtended = part('Card frame', [], {
			action: 'edit',
			extended: 'HubSettingsHomePage',
			registry: { mark: 'reuse-existing', state: 'differs' }
		});
		expect(extendedReused(failedExtended)).toBe(true);
		const b = {
			judge,
			parts: [failedExtended, part('Stat card', ['Card frame'])]
		} as unknown as TaskBuild;
		expect(reusedArgv(b, failedExtended)).toEqual(['--reused', JSON.stringify(['Stat card'])]);
		expect(isFrameSlotSource('let { children }: { children?: Snippet } = $props();')).toBe(true);
		expect(isFrameSlotSource('{@render children?.()}')).toBe(true);
		const unrelated = '// shows children\nlet { icon }: { icon?: Snippet } = $props();';
		expect(isFrameSlotSource(unrelated)).toBe(false);
	});
});

describe('frameOwnRows on extended shared parts', () => {
	test('preserves rows and icons for extended layout parts even with children snippet', async () => {
		const row = {
			id: 'e1',
			kind: 'text' as const,
			value: 'Home',
			box: { x: 10, y: 10, width: 40, height: 16 }
		};
		const icon = { id: 'e2', box: { x: 0, y: 10, width: 16, height: 16 }, name: 'home' };
		const sidebar = part('Sidebar', [], {
			kind: 'layout',
			action: 'edit',
			extended: 'HubRemindersPage',
			registry: { mark: 'reuse-existing', state: 'differs' }
		});
		const card = part('Card frame', [], {
			kind: 'component',
			action: 'edit',
			extended: 'HubRemindersPage',
			registry: { mark: 'reuse-existing', state: 'differs' }
		});
		const page = part('HubRemindersPage', ['Sidebar', 'Card frame'], { kind: 'page' });
		const sidebarRows = {
			part: 'Sidebar',
			kind: 'layout',
			rows: [row],
			icons: [icon]
		} as unknown as PartRows;
		const cardRows = {
			part: 'Card frame',
			kind: 'component',
			rows: [row],
			icons: [icon]
		} as unknown as PartRows;
		const fixed = {
			parts: [sidebarRows, cardRows, { part: 'HubRemindersPage', kind: 'page', rows: [row] }]
		} as unknown as JudgedBuildRows;
		const run = {
			build: { judge, parts: [sidebar, card, page] } as unknown as TaskBuild,
			ports: {
				source: async () => '{@render children?.()}'
			} as unknown as Parameters<typeof frameOwnRows>[0]['ports']
		};
		const keptLayout = await frameOwnRows(run, sidebar, fixed, sidebarRows);
		expect(keptLayout.rows).toEqual([row]);
		expect(keptLayout.icons).toEqual([icon]);
		expect(keptLayout.own).toBeUndefined();

		const strippedCard = await frameOwnRows(run, card, fixed, cardRows);
		expect(strippedCard.rows).toEqual([]);
		expect(strippedCard.icons).toBeUndefined();
		expect(strippedCard.own).toBe(true);
	});
});
