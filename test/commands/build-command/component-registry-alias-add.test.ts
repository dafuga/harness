import { afterEach, beforeEach, describe, expect, test } from 'vitest';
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
	type ListRepos
} from './componentRegistryListRepos';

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
