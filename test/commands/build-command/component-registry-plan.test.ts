import { describe, expect, test } from 'vitest';
import { markParts } from '../../../src/commands/development-tooling/build-command/componentRegistryPlan';
import { layoutFiles } from './buildLayoutFixture';
import { receiptFixture } from './buildTaskFixture';
import { me, registryBuild, registryPlanFixture, registryRow } from './componentRegistryFixture';

const now = Date.parse('2026-12-04T16:00:00.000Z');
const building = (component: string, owner: string, expires = '2026-12-04T17:00:00.000Z') =>
	registryRow(component, owner, { status: 'building', commit: undefined, from: 'ref', expires });
const passes = [registryRow('PageHeader', 'bgpgkd'), registryRow('StatusChip', 'xy6k6y')];

/** What the plan's shared parts become against the registry, by component. */
function marks(rows: ReturnType<typeof registryRow>[], take: string[] = []) {
	const { parts } = receiptFixture(registryPlanFixture()).taskBuild!;
	const made = markParts(parts, rows, { owner: me, now, take, backdrop: [] });
	return Object.fromEntries(made.map((mark) => [mark.part.component, mark.status]));
}

describe('marking a plan against the registry', () => {
	test('a passed component is reused, one another batch builds is awaited, the rest are new', () => {
		expect(marks([passes[0], building('StatusChip', 'xy6k6y')])).toEqual({
			...{ PageHeader: 'reuse', StatusChip: 'depend' },
			...{ Pill: 'new', ListRow: 'new' }
		});
	});

	test('only shared parts are marked: a section and the page are always this build’s own', () => {
		expect(Object.keys(marks(passes)).sort()).toEqual([
			...['ListRow', 'PageHeader', 'Pill', 'StatusChip']
		]);
	});

	test('a reservation of this build is still its own, and an expired one is free to take', () => {
		expect(marks([building('Pill', me)]).Pill).toBe('new');
		expect(marks([building('Pill', 'gone', '2026-12-04T15:59:00.000Z')]).Pill).toBe('new');
	});

	test('a failed component waits for its owner or the doctor unless this build takes it', () => {
		const failed = registryRow('Pill', 'vsg883', { status: 'FAIL', from: 'ref' });
		expect(marks([failed]).Pill).toBe('depend');
		expect(marks([failed], ['Pill']).Pill).toBe('new');
		expect(marks([registryRow('Pill', me, { status: 'FAIL', from: 'ref' })]).Pill).toBe('new');
	});

	test('a component is the same one by its package and file name, or by a listed alias', () => {
		const alias = registryRow('FilterOptionButton', 'eqgpe2', { aliases: ['Pill'] });
		expect(marks([alias]).Pill).toBe('reuse');
		const desktop = 'packages/desktop/src/components/shared-primitives/Pill.svelte';
		expect(marks([registryRow('Pill', 'gwt3ee', { target: desktop })]).Pill).toBe('new');
	});
});

describe('requirement 5: a page plan that uses PageHeader and StatusChip', () => {
	test('zero model calls are made for the two registered components', async () => {
		const built = await registryBuild({ rows: passes });
		expect(built.modelCalls('PageHeader')).toEqual([]);
		expect(built.modelCalls('StatusChip')).toEqual([]);
		// Every other part is still built by the model, and the page is finished.
		expect(built.worked.sort()).toEqual([
			...['HubListsHeader', 'HubListsListsTable', 'HubListsPage', 'ListRow', 'Pill']
		]);
		expect(built.result.status).toBe('built');
		expect(built.result.costUsd).toBe(2.5);
	});

	test('each is brought from its registered commit and judged against this page’s crop', async () => {
		const built = await registryBuild({ rows: passes });
		expect(built.registry).toEqual(expect.arrayContaining(['fetch PageHeader c0de10']));
		expect(built.registry).toEqual(expect.arrayContaining(['fetch StatusChip c0de10']));
		expect(built.judgedFiles.sort()).toEqual([
			`${layoutFiles}/PageHeader.svelte`,
			`${layoutFiles}/StatusChip.svelte`
		]);
		expect(built.part('PageHeader').registry).toMatchObject({ status: 'reuse', owner: 'bgpgkd' });
		expect(built.part('StatusChip').registry).toMatchObject({
			...{ status: 'reuse', owner: 'xy6k6y', branch: 'build/integration-4dec', commit: 'c0de10' }
		});
		// No target is registered for them: nothing scaffolds a second copy.
		const registered = built.fake.calls.filter((call) => call.startsWith('register')).join(' ');
		expect(registered).not.toMatch(/PageHeader|StatusChip/);
	});

	test('a component another batch is building costs nothing and the page waits for it', async () => {
		const built = await registryBuild({ rows: [passes[0], building('StatusChip', 'xy6k6y')] });
		expect(built.modelCalls('StatusChip')).toEqual([]);
		expect(built.modelCalls('PageHeader')).toEqual([]);
		expect(built.part('StatusChip').registry).toMatchObject({ status: 'depend', owner: 'xy6k6y' });
		// The parts that do not need it keep building; its users and the page wait.
		expect(built.worked.sort()).toEqual(['HubListsHeader', 'ListRow', 'Pill']);
		expect(built.result.status).toBe('build-blocked');
		expect(built.fake.handed).toEqual([]);
		expect(built.fake.notes.join('\n')).toContain('depend: StatusChip (xy6k6y)');
	});

	test('one that exists but is not this page’s drawing is neither rebuilt nor copied', async () => {
		const differs = { passed: false, detail: 'e4 [text] expected: Lists; seen: Scheduled' };
		const built = await registryBuild({
			rows: passes,
			judged: (part) => (part.component === 'PageHeader' ? differs : { passed: true, detail: '' })
		});
		expect(built.modelCalls('PageHeader')).toEqual([]);
		expect(built.part('PageHeader').registry).toMatchObject({ status: 'differs' });
		expect(built.part('PageHeader').stages.at(-1)).toMatchObject({ cause: 'differs' });
		expect(built.result.status).toBe('build-blocked');
	});
});

describe('what a build tells the registry', () => {
	test('a new shared component is reserved before it is built and shared once it passes', async () => {
		const built = await registryBuild({ rows: passes });
		const order = built.registry.filter((call) => /Pill|ListRow/.test(call));
		expect(order).toEqual([
			...['reserve Pill', 'reserve ListRow', 'passed Pill f00d', 'passed ListRow f00d']
		]);
		expect(built.part('Pill').registry).toMatchObject({
			...{ status: 'new', owner: me, branch: 'build/integration-4dec', commit: 'ab12cd' }
		});
		// A section or the page is never shared.
		expect(built.registry.join(' ')).not.toMatch(/HubLists/);
	});

	test('a reservation another run won first turns the part into one to wait for', async () => {
		const built = await registryBuild({ rows: passes, lost: ['Pill'] });
		expect(built.modelCalls('Pill')).toEqual([]);
		expect(built.part('Pill').registry).toMatchObject({ status: 'depend' });
		expect(built.worked).toEqual(['HubListsHeader']);
	});

	test('a component whose retry is spent is recorded failed, with where its evidence is', async () => {
		const spent = { status: 'failed', error: 'check failed', checkPassed: false, turns: 2 };
		const built = await registryBuild({
			rows: passes,
			outcome: (module) => (module === 'hub.Pill' ? spent : { turns: 1 })
		});
		expect(built.registry).toContain('failed Pill');
		expect(built.registry.join(' ')).not.toContain('passed Pill');
	});

	test('switched off, the registry is neither read nor written and every part is built', async () => {
		const built = await registryBuild({ rows: passes, switches: { off: true } });
		expect(built.registry).toEqual([]);
		expect(built.worked).toHaveLength(7);
		expect(built.part('StatusChip').registry).toBeUndefined();
	});
});
