import { describe, expect, test } from 'vitest';
import {
	askedLayouts,
	copyFailures
} from '../../../src/commands/development-tooling/build-command/part-tester/partLayoutUse';

const sidebar = 'packages/hub/src/components/shared-primitives/Sidebar.svelte';
const tabBar = 'packages/hub/src/components/shared-primitives/PhoneTabBar.svelte';
const uses = 'every page uses the same one and none draws';

describe('rows of a shared layout part rendered outside the shared component', () => {
	test('half of its rows drawn outside the shared component is a copy; one shared word is not', () => {
		const row = (name: string) => ({ row: `"${name}"`, where: '<a.own> at 16,16' });
		const found = { name: 'Sidebar', target: sidebar, rows: 4, marked: true };
		expect(copyFailures([{ ...found, copies: [row('Home')] }], '1440x960')).toEqual([]);
		expect(copyFailures([{ ...found, copies: [] }], '1440x960')).toEqual([]);
		const copy = copyFailures([{ ...found, copies: [row('Home'), row('Tasks')] }], '1440x960');
		expect(copy).toEqual([
			{
				...{ row: sidebar, check: 'compose', viewport: '1440x960' },
				expected: `the shared layout component Sidebar.svelte draws Sidebar, once: ${uses} a copy of it`,
				seen: '2 of 4 rows of Sidebar are drawn outside the shared component: "Home" in <a.own> at 16,16, "Tasks" in <a.own> at 16,16'
			}
		]);
		// A component without a scoped style has no mark: a second showing of its rows counts.
		const unmarked = { ...found, marked: false, copies: [row('Home'), row('Tasks')] };
		expect(copyFailures([unmarked], '1440x960')[0].seen).toMatch(
			/^2 of 4 rows of Sidebar are drawn a second time: /
		);
	});

	test('askedLayouts keeps each layout part viewport so desktop skips phone-only bars', () => {
		const fixed = {
			page: [],
			parts: [
				{ part: 'Sidebar', view: { width: 1440, height: 960 }, rows: [] },
				{ part: 'Phone tab bar', view: { width: 390, height: 844 }, rows: [] }
			]
		};
		const asked = askedLayouts(
			JSON.stringify([
				['Sidebar', sidebar],
				['Phone tab bar', tabBar]
			]),
			fixed
		);
		expect(asked).toEqual([
			{ name: 'Sidebar', target: sidebar, marks: [], rows: [], view: { width: 1440, height: 960 } },
			{ name: 'Phone tab bar', target: tabBar, marks: [], rows: [], view: { width: 390, height: 844 } }
		]);
	});
});
