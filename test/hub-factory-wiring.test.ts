import { describe, expect, it } from 'vitest';
import { executeCompareReferences } from '../output/built-factories/FactoryReferenceCheckFactory/steps/compare-references/compare-references';
import { runFactoryReferenceCheck } from '../src/commands/development-tooling/factory-command/factoryReferenceCli';
import { collectHostUse } from '../src/commands/development-tooling/factory-command/FactoryReferenceCheckFactory.hosts';

const PAGE = 'packages/reports/src/components/projects-sessions/hub-home/AppPage.svelte';

async function check(ref: Record<string, unknown>, hostUse: Record<string, unknown> = {}) {
	const result = await executeCompareReferences({
		'parsed-spec': { pages: [{ page: 'app', factories: [ref] }] },
		'repo-state': { pages: [{ page: 'app', file: PAGE, imports: [] }], hostUse },
		target: '',
		'rule-findings': [],
		'component-findings': [],
		'checked-factories': []
	});
	return (result.errors as Array<{ message: string }>).map((error) => error.message);
}

const listed = { name: 'AppsFactory', side: 'client' };
const shared = { ...listed, viaShell: true };
const use = (live: boolean, uses: boolean) => ({ AppsFactory: { host: 'host.ts', live, uses } });

describe('every factory the Hub design lists is used by the app', () => {
	it('holds for this repository', async () => {
		const result = await runFactoryReferenceCheck({ root: process.cwd() });
		expect(result.errors).toEqual([]);
	}, 120_000);

	it('fails a page factory its page does not import', async () => {
		expect(await check(listed)).toEqual([expect.stringContaining('does not import it')]);
	});

	it.each([
		['no host module', {}, 'names no host module'],
		['a host the app does not load', use(false, true), 'not loaded by the app'],
		['a host that does not use it', use(true, false), 'does not import it']
	])('fails a shared-view factory with %s', async (_case, hostUse, reason) => {
		expect(await check(shared, hostUse)).toEqual([expect.stringContaining(reason)]);
	});

	it('passes a shared-view factory a loaded module imports', async () => {
		expect(await check(shared, use(true, true))).toEqual([]);
	});

	it('proves each named host from real imports, through re-exported parts', () => {
		const hosts = collectHostUse(process.cwd()) ?? {};
		expect(hosts.SignInFactory).toMatchObject({ live: true, uses: true });
		expect(Object.entries(hosts).filter(([, host]) => !host.live || !host.uses)).toEqual([]);
	}, 60_000);
});
