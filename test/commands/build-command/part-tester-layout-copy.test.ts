import { describe, expect, test } from 'vitest';
import { copyFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partLayoutUse';

const sidebar = 'packages/hub/src/components/shared-primitives/Sidebar.svelte';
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
});
