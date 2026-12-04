import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { chip } from './componentRegistryRepos';
import {
	brokerList,
	brokerRef,
	failReserved,
	home,
	listRefs,
	listRepos,
	planShared,
	refEntry,
	reserve,
	vault,
	type ListRepos
} from './componentRegistryListRepos';

let repos: ListRepos;
const release = (page?: string, file = brokerList) =>
	planShared(repos.a, 'release', file, page ? { page } : {});
const refused = (run: Promise<string>) =>
	run.then(
		() => 'not refused',
		(error: Error) => error.message
	);

beforeEach(async () => {
	repos = await listRepos();
});
afterEach(() => repos.done());

describe(
	'harness plan shared release: a page gives a reservation back',
	{ timeout: 60_000 },
	() => {
		test('the owning page releases a component it planned by mistake', async () => {
			await reserve(repos.b, vault);
			expect(listRefs(repos)).toEqual([brokerRef]);
			expect(await release(vault)).toBe(
				'BrokerList is released: VaultRequestsPage no longer reserves it. Mark the plans that name it again (harness plan page <Page> --shared-only).'
			);
			expect(listRefs(repos)).toEqual([]);
			expect(await planShared(repos.b, 'list')).not.toMatch(/^BrokerList\s/m);
		});

		test('a failed reservation is released the same way', async () => {
			await reserve(repos.a, vault);
			await failReserved(repos.a, vault);
			expect(refEntry(repos)).toEqual({ owner: vault, status: 'FAIL' });
			expect(await release(vault)).toContain('BrokerList is released');
			expect(listRefs(repos)).toEqual([]);
		});

		test('with nothing to release it says so and succeeds, as often as it is run', async () => {
			const nothing = 'BrokerList is not reserved: nothing to release.';
			expect(await release(vault)).toBe(nothing);
			await reserve(repos.a, vault);
			await release(vault);
			expect(await release(vault)).toBe(nothing);
			expect(listRefs(repos)).toEqual([]);
		});
	}
);

describe('harness plan shared release: what it refuses', { timeout: 60_000 }, () => {
	test('another page’s reservation stays, with who owns it and what to do', async () => {
		await reserve(repos.b, home);
		const said = await refused(release(vault));
		expect(said).toBe(
			`Not released: BrokerList is PLANNED under HubHomePage, not VaultRequestsPage. Only HubHomePage releases it; to build it for VaultRequestsPage instead, run harness plan shared take ${brokerList} --page VaultRequestsPage.`
		);
		expect(refEntry(repos)).toEqual({ owner: home, status: 'PLANNED' });
	});

	test('an existing component is never released', async () => {
		const before = repos.tip();
		const said = await refused(release('xy6k6y', chip));
		expect(said).toMatch(
			/^Not released: StatusChip is EXISTING under xy6k6y at build\/integration@[0-9a-f]+\. Only a PLANNED or failed reservation is released\.$/
		);
		expect(repos.tip()).toBe(before);
	});

	test('the page must be named', async () => {
		await reserve(repos.a, vault);
		expect(await refused(release())).toMatch(/release <file> --page <Page>/);
		expect(listRefs(repos)).toEqual([brokerRef]);
	});
});
