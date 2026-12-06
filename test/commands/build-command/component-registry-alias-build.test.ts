import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { findCropRow } from '../../../src/commands/development-tooling/build-command/componentRegistry';
import { markSharedParts } from '../../../src/commands/development-tooling/build-command/componentRegistryPlan';
import {
	hydrateOwnerCrops,
	partCropSha
} from '../../../src/commands/development-tooling/build-command/componentRegistryRead';
import {
	reconcileMatchingCrops,
	withCropClaims
} from '../../../src/commands/development-tooling/build-command/componentRegistryRelease';
import { createTempDirectory } from '../../support/temporary';
import { layoutFiles } from './buildLayoutFixture';
import {
	fakeRegistry,
	hub,
	me,
	registryBuild,
	registryPlanFixture,
	registryRow
} from './componentRegistryFixture';

/** The component another batch built and tested for the part this page's plan calls Pill. */
const button = () => registryRow('FilterOptionButton', me, { aliases: ['Pill'] });
const buttonFile = `${layoutFiles}/FilterOptionButton.svelte`;
const pillMark = (built: Awaited<ReturnType<typeof registryBuild>>) =>
	built.marks.marks.find((mark) => mark.part === 'Pill')!;
/** Every worker turn a build paid for either name of the part. */
const turnsFor = (built: Awaited<ReturnType<typeof registryBuild>>) =>
	built.fake.turns.filter(([module]) => /\.(Pill|FilterOptionButton)$/.test(module));

/**
 * What `harness plan shared add <file> --alias Pill --page <page>` leaves of the list: the page's
 * own reservation of Pill is given back, and the component is listed with the alias.
 */
async function reconciled(list: ReturnType<typeof fakeRegistry>) {
	const reserved = list.rows.find((row) => row.component === 'Pill')!;
	expect(reserved).toMatchObject({ status: 'PLANNED', owner: me });
	expect(await list.as(me).release(reserved)).toBe(true);
	list.rows.push(button());
}

describe('a part the plan marked new-shared, whose component is then listed under an alias', () => {
	test('while its reservation stands the part stays this page’s to build: a direct entry outranks an alias', async () => {
		const list = fakeRegistry([]);
		await registryBuild({ list, start: false });
		list.rows.push(button());
		const again = await registryBuild({ list, start: false });
		expect(pillMark(again)).toMatchObject({ mark: 'new-shared', component: 'Pill', owner: me });
	});

	test('marked again after the reservation is given back, it is reuse-existing and reserves nothing', async () => {
		const list = fakeRegistry([]);
		expect(pillMark(await registryBuild({ list, start: false })).mark).toBe('new-shared');
		await reconciled(list);
		const planned = list.calls.length;
		const again = await registryBuild({ list, start: false });
		expect(pillMark(again)).toEqual({
			...{ part: 'Pill', mark: 'reuse-existing', component: 'FilterOptionButton', owner: me },
			...{ target: buttonFile, branch: 'build/integration-4dec', commit: 'c0de18' }
		});
		expect(list.calls.slice(planned).filter((call) => call.includes('Pill'))).toEqual([]);
		expect(list.rows.filter((row) => row.component === 'Pill')).toEqual([]);
	});

	test('a build of the page then pays no worker turn for the part', async () => {
		const list = fakeRegistry([]);
		await registryBuild({ list, start: false });
		await reconciled(list);
		const built = await registryBuild({ list });
		expect(built.result.status).toBe('built');
		expect(turnsFor(built)).toEqual([]);
		expect([...built.modelCalls('Pill'), ...built.modelCalls('FilterOptionButton')]).toEqual([]);
		expect(built.worked()).not.toContain('FilterOptionButton');
		expect(built.list.calls).toContain('fetch FilterOptionButton c0de18');
		expect(built.judgedFiles).toContain(buttonFile);
		expect(built.part('FilterOptionButton')).toMatchObject({
			...{ name: 'Pill', target: buttonFile },
			registry: { mark: 'reuse-existing', state: 'reuse', owner: me, commit: 'c0de18' }
		});
		expect(built.fake.calls.filter((call) => call.startsWith('register')).join(' ')).not.toMatch(
			/Pill|FilterOptionButton/
		);
	});
});

describe('a build begun before the component was listed under an alias', () => {
	test('a build begun on the old marks takes the listed component too, with no worker turn', async () => {
		const list = fakeRegistry([]);
		const begun = await registryBuild({ list, start: false });
		expect(begun.part('Pill').registry).toMatchObject({ mark: 'new-shared' });
		await reconciled(list);
		expect((await begun.again()).status).toBe('built');
		expect(turnsFor(begun)).toEqual([]);
		expect(begun.modelCalls('Pill')).toEqual([]);
		expect(begun.list.calls).toContain('fetch FilterOptionButton c0de18');
		expect(begun.part('FilterOptionButton')).toMatchObject({
			...{ name: 'Pill', target: buttonFile },
			registry: { state: 'reuse', component: 'FilterOptionButton', commit: 'c0de18' }
		});
		expect(list.rows.filter((row) => row.component === 'Pill')).toEqual([]);
	});
});

describe('auto-aliasing matching crops in mock build mode ($0 model spend)', () => {
	test('a second plan with matching crop auto-aliases onto the first component and builds with 0 turns', async () => {
		const crop = 'a'.repeat(64);
		const existing = registryRow('FilterOptionButton', 'HubTasksPage', { crop });
		const list = fakeRegistry([existing]);
		const base = registryPlanFixture(me);
		const plan = {
			...base,
			folder: '.',
			shared: base.shared.map((part) => (part.name === 'Pill' ? { ...part, crop } : part))
		};
		const crops = await reconcileMatchingCrops('.', list.as(me), plan, { page: me, package: hub });
		const marks = await markSharedParts(withCropClaims(list.as(me), crops), plan, {
			page: me,
			package: hub
		});
		expect(marks.marks.find((m) => m.part === 'Pill')).toMatchObject({
			mark: 'reuse-existing',
			component: 'FilterOptionButton',
			target: buttonFile
		});
		expect(existing.aliases).toEqual(['Pill']);
		expect(existing.note).toContain('Pill');
		expect(existing.note).toContain(me);

		const built = await registryBuild({ list, start: false });
		expect(built.part('FilterOptionButton').registry).toMatchObject({ mark: 'reuse-existing' });
		expect((await built.again()).status).toBe('built');
		expect(turnsFor(built)).toEqual([]);
		expect([...built.modelCalls('Pill'), ...built.modelCalls('FilterOptionButton')]).toEqual([]);
	});
});

describe('crop matching edge cases for wrappers, picture files, and hydration', () => {
	test('findCropRow prefers non-wrappers over PascalCase wrappers like CardFrame', () => {
		const crop = 'c'.repeat(64);
		const rows = [
			registryRow('CardFrame', 'HubPlansPage', { crop }),
			registryRow('PlanCard', 'HubPlansPage', { crop }),
			registryRow('DialogFrame', 'HubPlansPage', { crop: 'd'.repeat(64) }),
			registryRow('Framework', 'HubPlansPage', { crop: 'd'.repeat(64) })
		];
		expect(findCropRow(rows, `${layoutFiles}/SummaryCard.svelte`, crop)?.component).toBe(
			'PlanCard'
		);
		expect(findCropRow(rows, `${layoutFiles}/Other.svelte`, 'd'.repeat(64))?.component).toBe(
			'Framework'
		);
	});

	test('partCropSha ignores picture entries whose file differs from part.image', async () => {
		const dir = await createTempDirectory('harness-crop-sha-');
		try {
			const bytes = Buffer.from('actual-shared-9-bytes');
			writeFileSync(join(dir, 'shared-9.png'), bytes);
			const expected = createHash('sha256').update(bytes).digest('hex');
			const sha = partCropSha(dir, '.', { name: 'Card frame', image: 'shared-9.png' }, [
				{ name: 'Card frame', file: 'layout-0.png', sha256: '0'.repeat(64) }
			]);
			expect(sha).toBe(expected);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe('layout crop hydration and existing local checkout skips', () => {
	test('hydrateOwnerCrops reads layout source and reconcile skips existing local files', async () => {
		const dir = await createTempDirectory('harness-crop-hydrate-');
		try {
			const bytes = Buffer.from('layout-crop-bytes');
			const sha = createHash('sha256').update(bytes).digest('hex');
			const ownerDir = join(dir, 'output/build-plans/xy6k6y/run-1');
			mkdirSync(ownerDir, { recursive: true });
			writeFileSync(join(ownerDir, 'layout-0.png'), bytes);
			writeFileSync(
				join(ownerDir, 'run.json'),
				JSON.stringify({
					result: {
						layout: [
							{
								id: 'Sidebar',
								kind: 'layout',
								name: 'Sidebar',
								source: buttonFile,
								image: 'layout-0.png'
							}
						],
						shared: []
					}
				})
			);
			const existing = registryRow('FilterOptionButton', 'xy6k6y');
			hydrateOwnerCrops(dir, [existing]);
			expect(existing.crop).toBe(sha);

			const localTarget = `${layoutFiles}/LocalPill.svelte`;
			mkdirSync(join(dir, layoutFiles), { recursive: true });
			writeFileSync(join(dir, localTarget), '<div>local</div>\n');
			writeFileSync(join(dir, 'shared-0.png'), bytes);
			const list = fakeRegistry([existing]);
			await reconcileMatchingCrops(
				dir,
				list.as(me),
				{
					name: me,
					folder: '.',
					main: [],
					shared: [{ name: 'Local pill', image: 'shared-0.png' }]
				},
				{ page: me, package: hub }
			);
			expect(existing.aliases).toBeUndefined();
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
