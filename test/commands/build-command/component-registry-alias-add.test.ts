import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { markPlanRun } from '../../../src/commands/development-tooling/build-command/componentRegistryLive';
import { markSharedParts } from '../../../src/commands/development-tooling/build-command/componentRegistryPlan';
import {
	brokerList,
	brokerRef,
	builtStatusList,
	failReserved,
	home,
	listOf,
	listRefs,
	listRepos,
	passUnpublished,
	planShared,
	refEntry,
	registered,
	reserve,
	statusList,
	vault,
	writeCropPlan,
	type ListRepos
} from './componentRegistryListRepos';
import { chip } from './componentRegistryRepos';

let repos: ListRepos;
/** The page's published plan, as marking reads it: one shared part the plan calls Broker list. */
const plan = { name: vault, main: [], shared: [{ name: 'Broker list' }] };
const marked = (root: string) =>
	markSharedParts(listOf(root, vault), plan, { page: vault, package: 'packages/hub' });
const add = (page?: string) =>
	planShared(repos.a, 'add', statusList, {
		...{ alias: 'BrokerList', commit: builtStatusList(repos.a) },
		...(page ? { page } : {})
	});

beforeEach(async () => {
	repos = await listRepos();
});
afterEach(() => repos.done());

describe('adding a component under a name its own page reserved', { timeout: 60_000 }, () => {
	test('the plan reserved the name as a new component: the part is this page’s to build', async () => {
		const made = await marked(repos.a);
		expect(made.marks[0]).toMatchObject({ mark: 'new-shared', component: 'BrokerList' });
		expect(listRefs(repos)).toEqual([brokerRef]);
	});

	test('the add gives the reservation back and lists the component with the alias', async () => {
		await marked(repos.a);
		const said = await add(vault);
		expect(said).toContain('BrokerStatusList is EXISTING at build/integration@');
		expect(said).toContain(`BrokerList (PLANNED under ${vault}) was given back`);
		expect(listRefs(repos)).toEqual([]);
		expect(registered(repos).find((row) => row.component === 'BrokerStatusList')).toMatchObject({
			...{ owner: vault, status: 'EXISTING', branch: 'build/integration', aliases: ['BrokerList'] }
		});
		// The list shows one row for the part: no row is left under the alias name.
		const table = await planShared(repos.b, 'list');
		expect(table).toMatch(/^BrokerStatusList\s+\| VaultRequestsPage\s+\| EXISTING/m);
		expect(table).not.toMatch(/^BrokerList\s/m);
	});

	test('marked again, the plan’s part is the listed component and nothing is reserved', async () => {
		await marked(repos.a);
		await add(vault);
		const again = await marked(repos.b);
		expect(again.marks[0]).toMatchObject({
			...{ part: 'Broker list', mark: 'reuse-existing', component: 'BrokerStatusList' },
			...{ target: statusList, owner: vault, branch: 'build/integration' }
		});
		expect(again.marks[0].commit).toMatch(/^[0-9a-f]{40}$/);
		expect(listRefs(repos)).toEqual([]);
	});

	test('a failed reservation of the same page is given back the same way', async () => {
		await reserve(repos.a, vault);
		await failReserved(repos.a, vault);
		expect(refEntry(repos)).toEqual({ owner: vault, status: 'FAIL' });
		expect(await add(vault)).toContain(`BrokerList (FAIL under ${vault}) was given back`);
		expect(listRefs(repos)).toEqual([]);
	});
});

describe('an add that may not give the reservation back', { timeout: 60_000 }, () => {
	const unchanged = async (run: Promise<string>, reason: RegExp) => {
		const before = repos.tip();
		const refused = await run.then(
			() => undefined,
			(error: Error) => error.message
		);
		expect(refused).toMatch(reason);
		// One line, and neither the shared branch nor the reservation moved.
		expect(refused).not.toContain('\n');
		expect(repos.tip()).toBe(before);
		expect(listRefs(repos)).toEqual([brokerRef]);
		expect(registered(repos).map((row) => row.component)).toEqual(['StatusChip']);
	};

	test('another page owns it: refused with the owner and what to do', async () => {
		await reserve(repos.b, home);
		await unchanged(
			add(vault),
			/^Not added: BrokerList is PLANNED under HubHomePage, not VaultRequestsPage\. Only HubHomePage gives it back: run this add with --page HubHomePage, or without the alias BrokerList\.$/
		);
		expect(refEntry(repos)).toEqual({ owner: home, status: 'PLANNED' });
	});

	test('no page is named: refused, since the add must say which page speaks', async () => {
		await reserve(repos.a, vault);
		await unchanged(
			add(),
			/^Not added: BrokerList is PLANNED under VaultRequestsPage\. Only VaultRequestsPage gives it back: run this add with --page VaultRequestsPage, or without the alias BrokerList\.$/
		);
	});

	test('it already holds a commit of the component: refused, the alias would hide a real one', async () => {
		const held = await passUnpublished(repos.b, vault);
		await unchanged(
			add(vault),
			new RegExp(
				`^Not added: BrokerList is EXISTING under VaultRequestsPage at batch-b@${held.slice(0, 7)}[0-9a-f]*: an alias cannot stand for a component that exists\\. Run this add without the alias BrokerList\\.$`
			)
		);
		expect(refEntry(repos)).toEqual({ owner: vault, status: 'EXISTING' });
	});
});

describe('giving a reservation back while another computer changes it', { timeout: 60_000 }, () => {
	test('a reservation that changed after it was read is left as the other made it', async () => {
		await reserve(repos.a, vault);
		const [seen] = await listOf(repos.a, vault).view();
		expect(seen).toMatchObject({ component: 'BrokerList', from: 'ref' });
		// Another page takes it in between: the ref is no longer the object that was read.
		const claim = { component: 'BrokerList', target: brokerList, files: [brokerList] };
		expect(await listOf(repos.b, home).plan(claim, seen)).toBe(true);
		expect(await listOf(repos.a, vault).release(seen)).toBe(false);
		expect(refEntry(repos)).toEqual({ owner: home, status: 'PLANNED' });
		// Read again, the same call removes exactly what it saw.
		const [now] = await listOf(repos.a, vault).view();
		expect(await listOf(repos.a, vault).release(now)).toBe(true);
		expect(listRefs(repos)).toEqual([]);
	});
});

const hubRoute = 'packages/hub/src/routes/page/+page.svelte';
const desktopRoute = 'packages/desktop/src/routes/page/+page.svelte';
const statusRef = 'refs/harness/components/packages-hub/brokerstatuslist';
const cropA = Buffer.from('same-crop-bytes-v1');
const cropB = Buffer.from('different-crop-bytes-v2');
const shaA = createHash('sha256').update(cropA).digest('hex');

describe('aliasing duplicate shared-part names automatically when their crops match', { timeout: 60_000 }, () => {
	test('two planned names for one crop yield one alias, one ref, and a registry note', async () => {
		const planA = writeCropPlan(repos.a, vault, 'Broker status list', cropA);
		const first = await markPlanRun(repos.a, planA, hubRoute);
		expect(first?.marks.marks[0]).toMatchObject({ mark: 'new-shared', component: 'BrokerStatusList' });

		const planB = writeCropPlan(repos.b, home, 'Broker list', cropA);
		const second = await markPlanRun(repos.b, planB, hubRoute);
		expect(second?.marks.marks[0]).toMatchObject({
			...{ part: 'Broker list', mark: 'reuse-planned', component: 'BrokerStatusList' },
			...{ target: statusList, owner: vault }
		});
		expect(listRefs(repos)).toEqual([statusRef]);

		const row = (await listOf(repos.b, home).view()).find((r) => r.component === 'BrokerStatusList');
		expect(row?.aliases).toEqual(['BrokerList']);
		expect(row?.note).toContain('BrokerList');
		expect(row?.note).toContain(home);
		expect(row?.note).toContain(shaA.slice(0, 12));
	});

	test('once existing, the next plan reuses it with an automatic alias and registry note without hand-run --alias', async () => {
		const planA = writeCropPlan(repos.a, vault, 'Broker status list', cropA);
		await markPlanRun(repos.a, planA, hubRoute);
		await listOf(repos.a, vault).passed({
			component: 'BrokerStatusList',
			target: statusList,
			files: [statusList],
			commit: builtStatusList(repos.a)
		});

		const planB = writeCropPlan(repos.b, home, 'Broker list', cropA);
		const second = await markPlanRun(repos.b, planB, hubRoute);
		expect(second?.marks.marks[0]).toMatchObject({
			...{ part: 'Broker list', mark: 'reuse-existing', component: 'BrokerStatusList' },
			...{ target: statusList, owner: vault, branch: 'build/integration' }
		});
		expect(listRefs(repos)).toEqual([]);

		const listed = registered(repos).find((r) => r.component === 'BrokerStatusList');
		expect(listed?.aliases).toEqual(['BrokerList']);
		expect(listed?.note).toContain('BrokerList');
		expect(listed?.note).toContain(home);

		// Re-marking the same plan is idempotent: no duplicate alias or note.
		const noteBefore = listed?.note;
		await markPlanRun(repos.b, planB, hubRoute);
		const after = registered(repos).find((r) => r.component === 'BrokerStatusList');
		expect(after?.aliases).toEqual(['BrokerList']);
		expect(after?.note).toBe(noteBefore);
	});
});

describe('hydrating and scoping crop auto-aliasing', { timeout: 60_000 }, () => {
	test('hydrates missing crop from committed owner plan so existing entries auto-alias too', async () => {
		const ownerFolder = 'output/build-plans/xy6k6y/run-1';
		mkdirSync(join(repos.b, ownerFolder), { recursive: true });
		writeFileSync(join(repos.b, ownerFolder, 'shared-0.png'), cropA);
		writeFileSync(
			join(repos.b, ownerFolder, 'run.json'),
			JSON.stringify({
				result: {
					name: 'xy6k6y',
					shared: [{ name: 'Status chip', image: 'shared-0.png' }],
					pictures: [{ name: 'Status chip', file: 'shared-0.png', sha256: shaA }]
				}
			})
		);

		const planB = writeCropPlan(repos.b, home, 'State pill', cropA);
		const second = await markPlanRun(repos.b, planB, hubRoute);
		expect(second?.marks.marks[0]).toMatchObject({
			...{ part: 'State pill', mark: 'reuse-existing', component: 'StatusChip', target: chip }
		});
		const listed = registered(repos).find((r) => r.component === 'StatusChip');
		expect(listed?.aliases).toEqual(['StatePill']);
		expect(listed?.note).toContain('StatePill');
	});

	test('different crops and different packages do not auto-alias', async () => {
		const planA = writeCropPlan(repos.a, vault, 'Broker status list', cropA);
		await markPlanRun(repos.a, planA, hubRoute);

		const different = writeCropPlan(repos.b, home, 'Broker list', cropB);
		const diffMark = await markPlanRun(repos.b, different, hubRoute);
		expect(diffMark?.marks.marks[0]).toMatchObject({ mark: 'new-shared', component: 'BrokerList' });
		expect(listRefs(repos)).toEqual([brokerRef, statusRef]);

		const otherPkg = writeCropPlan(repos.b, 'DesktopHomePage', 'Desktop broker list', cropA);
		const pkgMark = await markPlanRun(repos.b, otherPkg, desktopRoute);
		expect(pkgMark?.marks.marks[0]).toMatchObject({
			mark: 'new-shared',
			component: 'DesktopBrokerList'
		});
	});
});
