import { describe, expect, test } from 'vitest';
import { isOwnerPageLive } from '../../../src/commands/development-tooling/build-command/componentRegistryLive';
import { layoutFiles } from './buildLayoutFixture';
import {
	fakeRegistry,
	me,
	plannedRow,
	registryBuild,
	registryRow
} from './componentRegistryFixture';

const existing = () => [registryRow('PageHeader', 'bgpgkd'), registryRow('StatusChip', 'xy6k6y')];

describe('a build follows its plan: PageHeader and StatusChip marked reuse-existing', () => {
	test('zero model calls are made for the two existing components', async () => {
		const built = await registryBuild({ rows: existing() });
		expect(built.modelCalls('PageHeader')).toEqual([]);
		expect(built.modelCalls('StatusChip')).toEqual([]);
		// Every other part is still built by the model, and the page is finished.
		expect(built.worked().sort()).toEqual([
			...['HubListsHeader', 'HubListsListsTable', 'HubListsPage', 'ListRow', 'Pill']
		]);
		expect(built.result.status).toBe('built');
		expect(built.result.costUsd).toBe(2.5);
	});

	test('each is brought from its pin and judged against this page’s crop', async () => {
		const built = await registryBuild({ rows: existing() });
		expect(built.list.calls).toEqual(
			expect.arrayContaining(['fetch PageHeader c0de10', 'fetch StatusChip c0de10'])
		);
		expect(built.judgedFiles.sort()).toEqual([
			`${layoutFiles}/PageHeader.svelte`,
			`${layoutFiles}/StatusChip.svelte`
		]);
		expect(built.part('PageHeader').registry).toMatchObject({ state: 'reuse', owner: 'bgpgkd' });
		expect(built.part('StatusChip').registry).toMatchObject({
			...{ mark: 'reuse-existing', state: 'reuse', owner: 'xy6k6y' },
			...{ branch: 'build/integration-4dec', commit: 'c0de10' }
		});
		// No target is registered for them: nothing scaffolds a second copy.
		const registered = built.fake.calls.filter((call) => call.startsWith('register')).join(' ');
		expect(registered).not.toMatch(/PageHeader|StatusChip/);
		expect(built.fake.notes.join('\n')).toContain(
			'reuse: PageHeader (bgpgkd), StatusChip (xy6k6y)'
		);
	});
});

describe('a reused part that is not this page’s drawing', () => {
	test('a component that exists but is not this page’s drawing is neither rebuilt, edited nor copied', async () => {
		const differs = { passed: false, detail: 'e4 [fill] expected: #1f2937; seen: #0f766e' };
		const built = await registryBuild({
			rows: existing(),
			judged: (part) => (part.component === 'StatusChip' ? differs : { passed: true, detail: '' })
		});
		expect(built.modelCalls('StatusChip')).toEqual([]);
		expect(built.part('StatusChip').registry).toMatchObject({ state: 'differs' });
		expect(built.part('StatusChip').stages.at(-1)).toMatchObject({ cause: 'differs' });
		expect(built.part('StatusChip').action).toBeUndefined();
		expect(built.result.status).toBe('build-blocked');
	});

	test('a layout part that differs is still extended for this page by one additive edit of its own file', async () => {
		const differs = { passed: false, detail: 'e4 [text] expected: Lists; seen: Scheduled' };
		let judged = 0;
		const built = await registryBuild({
			rows: existing(),
			judged: (part) =>
				part.component === 'PageHeader' && judged++ === 0 ? differs : { passed: true, detail: '' }
		});
		expect(built.part('PageHeader')).toMatchObject({ action: 'edit', extended: me });
		expect(built.part('PageHeader').target).toBe(`${layoutFiles}/PageHeader.svelte`);
		expect(built.fake.calls.filter((call) => call.startsWith('register')).join(' ')).toContain(
			'PageHeader'
		);
	});
});

describe('a part marked reuse-planned', () => {
	const rows = () => [existing()[0], plannedRow('StatusChip', 'HubHomePage')];

	test('costs nothing here and waits for the one build of the page that planned it', async () => {
		const built = await registryBuild({ rows: rows() });
		expect(built.part('StatusChip').registry).toMatchObject({
			...{ mark: 'reuse-planned', state: 'wait', owner: 'HubHomePage' }
		});
		expect(built.modelCalls('StatusChip')).toEqual([]);
		// The parts that do not need it keep building; its users and the page wait.
		expect(built.worked().sort()).toEqual(['HubListsHeader', 'ListRow', 'Pill']);
		expect(built.result.status).toBe('build-blocked');
		expect(built.fake.handed).toEqual([]);
		expect(built.fake.notes.join('\n')).toContain('wait: StatusChip (HubHomePage)');
	});

	test('is used as it is once that build has flipped it to EXISTING', async () => {
		const built = await registryBuild({ rows: rows() });
		const chip = built.list.rows.find((row) => row.component === 'StatusChip')!;
		Object.assign(chip, { status: 'EXISTING', commit: 'feed01', from: 'file' });
		expect((await built.again()).status).toBe('built');
		expect(built.modelCalls('StatusChip')).toEqual([]);
		expect(built.list.calls).toContain('fetch StatusChip feed01');
		expect(built.part('StatusChip').registry).toMatchObject({ state: 'reuse', commit: 'feed01' });
	});

	test('that arrives looking unlike this page’s drawing fails with the reason, never a second copy', async () => {
		const differs = { passed: false, detail: 'e2 [fill] expected: #1f2937; seen: #0f766e' };
		const built = await registryBuild({
			rows: rows(),
			judged: (part) => (part.component === 'StatusChip' ? differs : { passed: true, detail: '' })
		});
		const chip = built.list.rows.find((row) => row.component === 'StatusChip')!;
		Object.assign(chip, { status: 'EXISTING', commit: 'feed01', from: 'file' });
		expect((await built.again()).status).toBe('build-blocked');
		expect(built.modelCalls('StatusChip')).toEqual([]);
		expect(built.part('StatusChip').registry).toMatchObject({ state: 'differs' });
		expect(built.part('StatusChip').stages.at(-1)).toMatchObject({
			...{ result: 'fail', cause: 'differs' }
		});
		expect(built.part('StatusChip').stages.at(-1)?.detail).toContain('expected: #1f2937');
	});

	test('is built here when its owner page has no live run, recorded as shared, and reused by both pages', async () => {
		const list = fakeRegistry(rows(), [], () => false);
		const built = await registryBuild({ list });
		expect(built.result.status).toBe('built');
		expect(built.worked().filter((name) => name === 'StatusChip')).toHaveLength(1);
		expect(built.part('StatusChip').registry).toMatchObject({
			...{ mark: 'reuse-planned', state: 'build', owner: me, published: true },
			...{ branch: 'build/integration-4dec', commit: 'ab12cd' }
		});
		expect(list.rows.find((row) => row.component === 'StatusChip')).toMatchObject({
			status: 'EXISTING',
			owner: me,
			commit: 'ab12cd'
		});
		expect(list.calls).toContain('passed StatusChip f00d');
		const home = await registryBuild({ list, page: 'HubHomePage' });
		expect(home.result.status).toBe('built');
		expect(home.modelCalls('StatusChip')).toEqual([]);
		expect(home.part('StatusChip').registry).toMatchObject({
			state: 'reuse',
			owner: me,
			commit: 'ab12cd'
		});
	});

	test('still waits when its owner page has a live run', async () => {
		const list = fakeRegistry(rows(), [], (owner) => owner === 'HubHomePage');
		const built = await registryBuild({ list });
		expect(built.part('StatusChip').registry).toMatchObject({
			mark: 'reuse-planned',
			state: 'wait',
			owner: 'HubHomePage'
		});
		expect(built.modelCalls('StatusChip')).toEqual([]);
		expect(built.result.status).toBe('build-blocked');
	});
});

describe('isOwnerPageLive', () => {
	const execFor =
		(checkCode: number, open: unknown[], runs: unknown[] = []) =>
		async (args: string[]) => {
			if (args[0] === 'check') return { code: checkCode, stdout: JSON.stringify({ open }) };
			return { code: 0, stdout: JSON.stringify(runs) };
		};

	test('returns false when no open item or item is blocked/open', async () => {
		expect(await isOwnerPageLive('.', 'HubHomePage', execFor(0, []))).toBe(false);
		expect(
			await isOwnerPageLive(
				'.',
				'HubTasksPage',
				execFor(5, [{ id: 't1', title: 'Build page: HubTasksPage', status: 'blocked' }])
			)
		).toBe(false);
	});

	test('returns true when in_progress with a running run, and false when all runs finished', async () => {
		const item = { id: 't1', title: 'Build page: HubTasksPage', status: 'in_progress' };
		expect(
			await isOwnerPageLive('.', 'HubTasksPage', execFor(5, [item], [{ state: 'running' }]))
		).toBe(true);
		expect(
			await isOwnerPageLive('.', 'HubTasksPage', execFor(5, [item], [{ state: 'finished' }]))
		).toBe(false);
	});

	test('returns true when tracker check errors so a part is not built blind', async () => {
		expect(await isOwnerPageLive('.', 'HubTasksPage', execFor(1, []))).toBe(true);
	});
});

describe('a part marked new-shared', () => {
	test('is built once here and flipped to EXISTING with its pin when it passes', async () => {
		const built = await registryBuild({ rows: existing() });
		expect(built.list.calls.filter((call) => /Pill|ListRow/.test(call))).toEqual([
			...[`plan ListRow ${me}`, `plan Pill ${me}`, 'passed Pill f00d', 'passed ListRow f00d']
		]);
		expect(built.part('Pill').registry).toMatchObject({
			...{ mark: 'new-shared', state: 'build', owner: me, published: true },
			...{ branch: 'build/integration-4dec', commit: 'ab12cd' }
		});
		expect(built.list.rows.find((row) => row.component === 'Pill')?.status).toBe('EXISTING');
		// A section or the page is never listed.
		expect(built.list.calls.map((call) => call.split(' ')[1]).join(' ')).not.toMatch(/HubLists/);
	});

	test('whose flip the list refuses stays unflipped, with the one-line reason and no further model call', async () => {
		const reason =
			'Pill.svelte imports ./Dot.svelte, which is not on build/integration-4dec and is not an existing shared component (not in the list).';
		const list = fakeRegistry(existing());
		const refusing = (owner: string) => ({
			...list.as(owner),
			passed: async (claim: { component: string }) => {
				if (claim.component === 'Pill') throw new Error(reason);
				return { published: true, branch: 'build/integration-4dec', commit: 'ab12cd' };
			}
		});
		const built = await registryBuild({ list: { ...list, as: refusing } });
		expect(built.part('Pill').registry).toMatchObject({
			...{ state: 'build', reason: `not listed as existing yet: ${reason}` }
		});
		expect(built.part('Pill').registry?.published).toBeUndefined();
		expect(list.rows.find((row) => row.component === 'Pill')?.status).toBe('PLANNED');
		expect(built.worked().filter((name) => name === 'Pill')).toHaveLength(1);
		expect(built.fake.notes.join('\n')).toContain(`Pill is not listed as existing yet: ${reason}`);
		expect(built.result.status).toBe('built');
	});

	test('whose retry is spent is recorded failed, with where its evidence is', async () => {
		const spent = { status: 'failed', error: 'check failed', checkPassed: false, turns: 2 };
		const built = await registryBuild({
			rows: existing(),
			outcome: (module) => (module === 'hub.Pill' ? spent : { turns: 1 })
		});
		expect(built.list.calls).toContain('failed Pill /evidence/Pill');
		expect(built.list.calls.join(' ')).not.toContain('passed Pill');
		expect(built.list.rows.find((row) => row.component === 'Pill')).toMatchObject({
			...{ status: 'FAIL', owner: me }
		});
	});
});

describe('a plan from before marks', () => {
	test('builds as it always did: the list is not read and every part is built', async () => {
		const built = await registryBuild({ rows: existing(), unmarked: true });
		expect(built.list.calls.filter((call) => !call.startsWith('plan '))).toEqual([]);
		expect(built.worked()).toHaveLength(7);
		expect(built.part('StatusChip').registry).toBeUndefined();
	});
});

describe('a change plan: the page is a registered unit and its plan decides on existing units', () => {
	test('a part it calls new, which the list holds on another branch, is reused and not built again', async () => {
		const built = await registryBuild({ rows: existing(), start: false });
		built.part('StatusChip').action = 'new';
		expect((await built.again()).status).toBe('built');
		expect(built.modelCalls('StatusChip')).toEqual([]);
		expect(built.list.calls).toContain('fetch StatusChip c0de10');
		expect(built.part('StatusChip').registry).toMatchObject({ state: 'reuse', owner: 'xy6k6y' });
	});

	test('a unit of this checkout it adapts stays the change plan’s own to edit', async () => {
		const built = await registryBuild({ rows: existing(), start: false });
		built.part('StatusChip').action = 'edit';
		await built.again();
		expect(built.list.calls).not.toContain('fetch StatusChip c0de10');
		expect(built.part('StatusChip').registry?.state).toBeUndefined();
	});
});
