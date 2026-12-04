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
import { registryTable } from '../../../src/commands/development-tooling/build-command/componentRegistryTable';
import type { RegistryEntry } from '../../../src/commands/development-tooling/build-command/componentRegistry.types';
import { layoutFiles } from './buildLayoutFixture';
import { registryRow } from './componentRegistryFixture';

const entry = (component: string, owner: string, more: Partial<RegistryEntry> = {}) => {
	const { from, ...row } = registryRow(component, owner, more);
	return (void from, row);
};
const now = Date.parse('2026-12-04T17:05:00.000Z');

describe('the identity of a registered component', () => {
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
});

describe('the registry file on the shared branch', () => {
	test('it is read back as it was written, sorted by component', () => {
		const text = registryFileText([entry('StatusChip', 'xy6k6y'), entry('CardFrame', 'vsg883')]);
		expect(text.endsWith('\n')).toBe(true);
		expect(parseRegistryFile(text).map((row) => row.component)).toEqual([
			...['CardFrame', 'StatusChip']
		]);
		expect(parseRegistryFile(undefined)).toEqual([]);
		expect(() => parseRegistryFile('{"schemaVersion":1,"components":[{"owner":1}]}')).toThrow();
	});

	test('a new pass replaces the entry of the same component and keeps the others', () => {
		const before = [entry('StatusChip', 'xy6k6y'), entry('CardFrame', 'vsg883')];
		const after = upsertEntry(before, entry('StatusChip', 'xy6k6y', { commit: 'feed01' }));
		expect(after).toHaveLength(2);
		expect(after.find((row) => row.component === 'StatusChip')?.commit).toBe('feed01');
	});
});

describe('one view of the file and the reservations', () => {
	const reserved = (component: string, owner: string, more: Partial<RegistryEntry> = {}) =>
		registryRow(component, owner, {
			...{ status: 'building', commit: undefined, from: 'ref', branch: `build/${owner}` },
			...{ at: '2026-12-04T16:00:00.000Z', expires: '2026-12-04T18:00:00.000Z' },
			...more
		});

	test('every component stands once: a pass on the branch outranks a reservation', () => {
		const rows = mergeRegistry(
			[entry('StatusChip', 'xy6k6y'), entry('CardFrame', 'vsg883')],
			[reserved('StatusChip', 'late'), reserved('SearchInput', 'eqgpe2')]
		);
		expect(rows.map((row) => `${row.component} ${row.status} ${row.owner} ${row.from}`)).toEqual([
			'CardFrame PASS vsg883 file',
			'SearchInput building eqgpe2 ref',
			'StatusChip PASS xy6k6y file'
		]);
	});

	test('the table lists component, owner, status, branch and commit, and age', () => {
		const rows = mergeRegistry(
			[entry('StatusChip', 'xy6k6y', { commit: 'd3ad9d43f0aa11' })],
			[
				reserved('SearchInput', 'eqgpe2'),
				reserved('Pill', 'gone', { expires: '2026-12-04T17:00:00.000Z' }),
				reserved('TextInput', 's7weq1', { status: 'FAIL', evidence: 'build/s7weq1:build.json' })
			]
		);
		const lines = registryTable(rows, now).split('\n');
		expect(lines[0]).toMatch(/^component +\| owner +\| status +\| branch\/commit +\| age$/);
		expect(lines.slice(2).map((line) => line.replace(/ +/g, ' '))).toEqual([
			'Pill | gone | building (expired) | build/gone | 1h 5m',
			'SearchInput | eqgpe2 | building | build/eqgpe2 | 1h 5m',
			'StatusChip | xy6k6y | PASS | build/integration-4dec@d3ad9d43f0 | 2h 5m',
			'TextInput | s7weq1 | FAIL | build/s7weq1 | 1h 5m'
		]);
		expect(registryTable([], now)).toContain('no components');
	});
});

describe('the registry settings of harness.build.json', () => {
	const file = JSON.stringify({ registry: { branch: 'build/integration-4dec', publish: true } });

	test('a project that names no registry has none', () => {
		expect(registryConfig(undefined)).toBeUndefined();
		expect(registryConfig('{"failureDoctor":"sbk6zejn71"}')).toBeUndefined();
	});

	test('the file names the branch and whether a pass is published; an option overrides it', () => {
		expect(registryConfig(file)).toMatchObject({
			...{ remote: 'origin', branch: 'build/integration-4dec', publish: true },
			...{ file: 'harness.build.registry.json', refs: 'refs/harness/components' },
			...{ reservationMinutes: 120, publishTries: 4 }
		});
		expect(registryConfig(file, { publish: false })?.publish).toBe(false);
		expect(registryConfig(file, { off: true })).toBeUndefined();
		// Publishing is off until the project's file switches it on.
		const quiet = JSON.stringify({ registry: { branch: 'main' } });
		expect(registryConfig(quiet)?.publish).toBe(false);
		expect(registryConfig(quiet, { publish: true })?.publish).toBe(true);
	});
});
