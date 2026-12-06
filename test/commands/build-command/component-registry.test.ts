import { describe, expect, test } from 'vitest';
import {
	componentKey,
	findRow,
	mergeRegistry,
	parseRegistryFile,
	registryFileText,
	registryRef,
	upsertEntry
} from '../../../src/commands/development-tooling/build-command/componentRegistry';
import { registryConfig } from '../../../src/commands/development-tooling/build-command/componentRegistryConfig';
import {
	marksTable,
	registryTable
} from '../../../src/commands/development-tooling/build-command/componentRegistryTable';
import type { RegistryEntry } from '../../../src/commands/development-tooling/build-command/componentRegistry.types';
import { layoutFiles } from './buildLayoutFixture';
import { registryRow } from './componentRegistryFixture';

const entry = (component: string, owner: string, more: Partial<RegistryEntry> = {}) => {
	const { from, ...row } = registryRow(component, owner, more);
	return (void from, row);
};
const planned = (component: string, owner: string, more: Partial<RegistryEntry> = {}) =>
	registryRow(component, owner, {
		...{ status: 'PLANNED', commit: undefined, from: 'ref', branch: `build/${owner}` },
		...{ at: '2026-12-04T16:00:00.000Z' },
		...more
	});
const now = Date.parse('2026-12-04T17:05:00.000Z');

describe('the identity of a listed component', () => {
	test('its key is its package and file name, whatever case a plan writes', () => {
		expect(componentKey(`${layoutFiles}/StatusChip.svelte`)).toBe('packages/hub:statuschip');
		expect(componentKey('src/components/shared-primitives/Pill.svelte')).toBe('.:pill');
		expect(registryRef('refs/harness/components', `${layoutFiles}/StatusChip.svelte`)).toBe(
			'refs/harness/components/packages-hub/statuschip'
		);
	});

	test('a part finds its row by key or alias, never across packages', () => {
		const rows = [registryRow('CardFrame', 'vsg883', { aliases: ['ContentCardFrame'] })];
		expect(findRow(rows, `${layoutFiles}/CardFrame.svelte`)?.owner).toBe('vsg883');
		expect(findRow(rows, `${layoutFiles}/ContentCardFrame.svelte`)?.component).toBe('CardFrame');
		const desktop = 'packages/desktop/src/components/shared-primitives/CardFrame.svelte';
		expect(findRow(rows, desktop)).toBeUndefined();
	});

	test('canonical names keep precedence over aliases across collisions, normalization, and plurals', () => {
		const aliased = registryRow('TextButton', 's7weq1', {
			aliases: ['StatusChip', 'status-chip', 'StatusChips']
		});
		const canonical = registryRow('StatusChip', 'xy6k6y');
		for (const ordered of [
			[aliased, canonical],
			[canonical, aliased]
		]) {
			expect(findRow(ordered, `${layoutFiles}/StatusChip.svelte`)?.component).toBe('StatusChip');
			expect(findRow(ordered, `${layoutFiles}/status-chip.svelte`)?.component).toBe('StatusChip');
			expect(findRow(ordered, `${layoutFiles}/StatusChips.svelte`)?.component).toBe('StatusChip');
		}
		const pluralCanonical = [
			registryRow('StatusChip', 'xy6k6y'),
			registryRow('StatusChips', 'ab12cd')
		];
		expect(findRow(pluralCanonical, `${layoutFiles}/StatusChips.svelte`)?.component).toBe(
			'StatusChips'
		);
		expect(findRow(pluralCanonical, `${layoutFiles}/StatusChip.svelte`)?.component).toBe(
			'StatusChip'
		);
	});
});

describe('normalized and plural lookup matrix', () => {
	const matrixRows = [
		registryRow('CardFrame', 'vsg883', { aliases: ['Content card frame', 'card-shell'] }),
		registryRow('StatusChip', 'xy6k6y', { aliases: ['FilterPill', 'v1.2 Pill'] }),
		registryRow('StatusEntry', 'e1'),
		registryRow('StatusBadge', 'e2'),
		registryRow('StatusBox', 'e3'),
		registryRow('Status', 'e4'),
		registryRow('Progress', 'e5'),
		registryRow('TabItems', 'e6')
	];
	const cases: Array<[string, string | undefined]> = [
		[`${layoutFiles}/card-frame.svelte`, 'CardFrame'],
		[`${layoutFiles}/card_frame.svelte`, 'CardFrame'],
		[`${layoutFiles}/content-card-frame.svelte`, 'CardFrame'],
		[`${layoutFiles}/CardShell.svelte`, 'CardFrame'],
		[`${layoutFiles}/StatusChips.svelte`, 'StatusChip'],
		[`${layoutFiles}/FilterPills.svelte`, 'StatusChip'],
		[`${layoutFiles}/v12-pill.svelte`, 'StatusChip'],
		[`${layoutFiles}/V1.svelte`, undefined],
		[`${layoutFiles}/StatusEntries.svelte`, 'StatusEntry'],
		[`${layoutFiles}/StatusBadges.svelte`, 'StatusBadge'],
		[`${layoutFiles}/StatusBoxes.svelte`, 'StatusBox'],
		[`${layoutFiles}/Statuses.svelte`, 'Status'],
		[`${layoutFiles}/TabItem.svelte`, 'TabItems'],
		[`${layoutFiles}/Statu.svelte`, undefined],
		[`${layoutFiles}/Progres.svelte`, undefined],
		[`${layoutFiles}/.svelte`, undefined],
		['packages/desktop/src/components/shared-primitives/card-frame.svelte', undefined]
	];

	test.each(cases)('resolves %s to %s', (target, expected) => {
		expect(findRow(matrixRows, target)?.component).toBe(expected);
	});
});

describe('the list file on the shared branch', () => {
	test('it is read back as it was written, sorted by component', () => {
		const text = registryFileText([entry('StatusChip', 'xy6k6y'), entry('CardFrame', 'vsg883')]);
		expect(text.endsWith('\n')).toBe(true);
		expect(parseRegistryFile(text).map((row) => row.component)).toEqual([
			...['CardFrame', 'StatusChip']
		]);
		expect(parseRegistryFile(undefined)).toEqual([]);
		expect(() => parseRegistryFile('{"schemaVersion":1,"components":[{"owner":1}]}')).toThrow();
	});

	test('a new pass replaces the entry of the same component and keeps its aliases', () => {
		const before = [
			entry('StatusChip', 'xy6k6y', { aliases: ['StateChip'] }),
			entry('CardFrame', 'v')
		];
		const after = upsertEntry(before, entry('StatusChip', 'xy6k6y', { commit: 'feed01' }));
		expect(after).toHaveLength(2);
		expect(after.find((row) => row.component === 'StatusChip')).toMatchObject({
			...{ commit: 'feed01', aliases: ['StateChip'] }
		});
	});
});

describe('one view of existing and planned components', () => {
	test('every component stands once: an existing one outranks a planned ref and a bare file', () => {
		const tree = registryRow('SearchInput', 'main', { from: 'tree' });
		const rows = mergeRegistry(
			[entry('StatusChip', 'xy6k6y'), entry('CardFrame', 'vsg883')],
			[planned('StatusChip', 'HubTasksPage'), planned('SearchInput', 'HubListsPage')],
			[tree, registryRow('BackLink', 'main', { from: 'tree' })]
		);
		expect(rows.map((row) => `${row.component} ${row.status} ${row.owner} ${row.from}`)).toEqual([
			'BackLink EXISTING main tree',
			'CardFrame EXISTING vsg883 file',
			'SearchInput PLANNED HubListsPage ref',
			'StatusChip EXISTING xy6k6y file'
		]);
	});

	test('the table lists component, owner, status, pin and age', () => {
		const rows = mergeRegistry(
			[entry('StatusChip', 'xy6k6y', { commit: 'd3ad9d43f0aa11' })],
			[
				planned('SearchInput', 'HubListsPage'),
				planned('TextInput', 'HubSignInPage', { status: 'FAIL', evidence: '/evidence/TextInput' })
			]
		);
		const lines = registryTable(rows, now).split('\n');
		expect(lines[0]).toMatch(/^component +\| owner +\| status +\| branch\/commit +\| age$/);
		expect(lines.slice(2).map((line) => line.replace(/ +/g, ' '))).toEqual([
			'SearchInput | HubListsPage | PLANNED | build/HubListsPage | 1h 5m',
			'StatusChip | xy6k6y | EXISTING | build/integration-4dec@d3ad9d4 | 2h 5m',
			'TextInput | HubSignInPage | FAIL | build/HubSignInPage | 1h 5m'
		]);
		expect(registryTable([], now)).toContain('no components');
	});

	test('a plan’s marks read as a table of parts', () => {
		const text = marksTable([
			{ part: 'Lists table', mark: 'page-specific' },
			{ part: 'Pill', mark: 'reuse-planned', component: 'Pill', owner: 'HubHomePage' }
		]);
		expect(
			text
				.split('\n')
				.slice(2)
				.map((line) => line.replace(/ +/g, ' '))
		).toEqual([
			'Lists table | page-specific | - | - | -',
			'Pill | reuse-planned | Pill | HubHomePage | -'
		]);
	});
});

describe('the registry settings of harness.build.json', () => {
	const file = JSON.stringify({ registry: { branch: 'build/integration-4dec', publish: true } });

	test('a project that names no list has none', () => {
		expect(registryConfig(undefined)).toBeUndefined();
		expect(registryConfig('{"failureDoctor":"sbk6zejn71"}')).toBeUndefined();
	});

	test('the file names the branch and whether a pass is published; a run can override it', () => {
		expect(registryConfig(file)).toMatchObject({
			...{ remote: 'origin', branch: 'build/integration-4dec', publish: true },
			...{ file: 'harness.build.registry.json', refs: 'refs/harness/components', publishTries: 4 }
		});
		expect(registryConfig(file, { publish: false })?.publish).toBe(false);
		expect(registryConfig(file, { off: true })).toBeUndefined();
		// Publishing is off until the project's file switches it on.
		const quiet = JSON.stringify({ registry: { branch: 'main', package: 'packages/hub' } });
		expect(registryConfig(quiet)).toMatchObject({ publish: false, package: 'packages/hub' });
	});
});
