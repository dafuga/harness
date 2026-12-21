import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { planCheck } from '../scripts/run-checks';
import {
	claimOrder,
	clearReleaseClaims,
	releaseClaims,
	runClaimedShards
} from '../scripts/shared-checks/checkReleaseClaims';
import { partialRelease, planReleaseShards } from '../scripts/shared-checks/checkReleasePlan';
import type { HostResult } from '../scripts/shared-checks/checkRelease.types';
import { joinReleaseHosts } from '../scripts/shared-checks/checkReleaseShare';
import type { ResourceSnapshot } from '../src/core/execution-runtimes/resourceTypes';
import type { CheckPlan } from '../scripts/shared-checks/sharedCheck.types';
import { withTempDir } from './support/temporary';

const share = '11111111-2222-4333-8444-555555555555';
const browser = ['test:e2e', 'test:package', 'check:desktop', 'check:hub', 'check:reports-source'];
const plan: CheckPlan = {
	mode: 'release',
	checks: planCheck([]).steps.map((id) => ({
		id,
		command: ['bun', id],
		...(browser.includes(id) && { browser: true })
	}))
};
const names = (checks = plan.checks) => planReleaseShards(checks).map(({ name }) => name);
const signal = new AbortController().signal;

/** What one computer reports after running the given parts. */
function report(host: string, parts: string[], failed: string[] = []): HostResult {
	const mine = planReleaseShards(plan.checks).filter(({ name }) => parts.includes(name));
	const ids = new Set(
		mine.flatMap(({ steps }) => steps.filter((s) => s.reported).map((s) => s.check.id))
	);
	const checks = [...ids].map((id) => ({
		id,
		source: 'executed' as const,
		shard: mine
			.filter(({ steps }) => steps.some((step) => step.reported && step.check.id === id))
			.map(({ name }) => name)
			.join(' '),
		...(failed.includes(id) && { verdict: 'failed' as const })
	}));
	return { host, result: { status: 'passed', batch: [], checks, elapsedMs: 1 } };
}

test('two computers claim every part exactly once through the shared repository', async () => {
	await withTempDir('release-share-', async (root) => {
		const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
		git('init', '-q', '--bare', 'origin.git');
		const computers = ['daniel-primary-mbp', 'dcnuc3'].map((host) => {
			git('clone', '-q', 'origin.git', host);
			return { host, repo: join(root, host), ran: [] as string[] };
		});
		await Promise.all(
			computers.map(async ({ repo, ran, host }) => {
				const candidate = { repo, base: 'b', commit: 'c', tree: 't', share };
				const claims = releaseClaims(candidate, () => Promise.reject(new Error('not used')));
				const run = async ({ name }: { name: string }) => {
					ran.push(name);
					await new Promise((done) => setTimeout(done, 80));
				};
				const room = (running: number) => Promise.resolve(running < 2);
				const shards = planReleaseShards(plan.checks);
				await runClaimedShards(shards, { ...claims, room, pollMs: 5 }, run, signal, host);
			})
		);
		expect(computers.flatMap(({ ran }) => ran).sort()).toEqual(names().sort());
		for (const { ran } of computers) expect(ran.length).toBeGreaterThan(0);
		clearReleaseClaims(computers[0].repo, share);
		expect(git('-C', 'origin.git', 'for-each-ref')).toBe('');
	});
}, 60_000);

test('a computer that may not run browser tests is never offered them', () => {
	const own = partialRelease(plan, { share }, false);
	expect(own.parts).toEqual(['static', 'unit-1', 'unit-2', 'unit-3', 'unit-4', 'apps']);
	expect(own.checks.some((check) => check.browser)).toBe(false);
	expect(partialRelease(plan, { share }, true).parts).toEqual(names());
});

test('both computers together give one verdict for each check', () => {
	const mac = ['static', 'unit-1', 'unit-3', 'apps'];
	const nuc = names().filter((name) => !mac.includes(name));
	const good = joinReleaseHosts(plan.checks, [report('mac', mac), report('nuc', nuc)]);
	expect(good.status).toBe('passed');
	expect(good.checks.map(({ id }) => id)).toEqual(plan.checks.map(({ id }) => id));
	expect(good.parts).toMatchObject([{ host: 'mac' }, { host: 'nuc' }]);
	const bad = joinReleaseHosts(plan.checks, [
		report('mac', mac, ['lint']),
		report('nuc', nuc, ['test:e2e'])
	]);
	expect(bad.status).toBe('failed');
	expect(bad.checks.filter(({ verdict }) => verdict).map(({ id }) => id)).toEqual(
		plan.checks.map(({ id }) => id).filter((id) => ['lint', 'test:e2e'].includes(id))
	);
});

test('parts lost with a computer are reported as not run, never as passed', () => {
	const mac = names().filter((name) => name !== 'unit-2' && name !== 'hub');
	const lost = joinReleaseHosts(plan.checks, [report('mac', mac), report('nuc', [])]);
	expect(lost.status).toBe('failed');
	expect(lost.checks.filter(({ verdict }) => verdict === 'blocked').map(({ id }) => id)).toEqual(
		plan.checks.map(({ id }) => id).filter((id) => ['test:unit', 'check:hub'].includes(id))
	);
});

test('the default order keeps the longest browser parts first', () => {
	const order = claimOrder(planReleaseShards(plan.checks), 'other').map(({ name }) => name);
	expect(order.slice(0, 8).every((name) => name.startsWith('e2e-'))).toBe(true);
	expect(order.slice(-6)).toEqual(['static', 'unit-1', 'unit-2', 'unit-3', 'unit-4', 'apps']);
	expect([...order].sort()).toEqual(names().sort());
});

test('a lost answer while looking for free parts does not end the run', async () => {
	let asked = 0;
	const ran: string[] = [];
	await runClaimedShards(
		planReleaseShards(plan.checks),
		{
			taken: () => {
				if (++asked % 2) throw new Error('git ls-remote exited SIGTERM');
				return new Set(ran);
			},
			claim: () => true,
			room: () => Promise.resolve(true),
			pollMs: 1
		},
		({ name }) => Promise.resolve(void ran.push(name)),
		signal
	);
	expect(ran.sort()).toEqual(names().sort());
});

test('a busy computer keeps its one part but takes no more', async () => {
	const free = { status: 'available', memoryPressure: 'normal', usableCores: 18 } as const;
	const room = async (cores: number, gib: number, running: number) =>
		await releaseClaims({ repo: '.', base: 'b', commit: 'c', tree: 't', share }, () =>
			Promise.resolve({
				...free,
				cpuAvailableCores: cores,
				memoryAvailableBytes: gib * 2 ** 30
			} as ResourceSnapshot)
		).room(running);
	expect(await room(10, 16, 4)).toBe(true);
	expect(await room(10, 9, 4)).toBe(false);
	expect(await room(2, 16, 4)).toBe(false);
	expect(await room(2, 9, 0)).toBe(true);
});

test('primary and NUC prefer different slices and retain all fallback work', () => {
	const shards = planReleaseShards(plan.checks);
	const order = (node: string) => claimOrder(shards, node).map((s) => s.name);
	const macOrder = order('daniel-primary-mbp');
	const nucOrder = order('dcnuc3');
	expect(macOrder.slice(0, 2)).toEqual(['e2e-4', 'unit-1']);
	expect(nucOrder.slice(0, 2)).toEqual(['e2e-2', 'package']);
	expect([...macOrder.slice(0, 6), ...nucOrder.slice(0, 6)].sort()).toEqual(
		[
			'apps',
			'static',
			'unit-1',
			'unit-2',
			'package',
			'e2e-1',
			'e2e-2',
			'e2e-3',
			'e2e-4',
			'e2e-5',
			'e2e-6',
			'e2e-7'
		].sort()
	);
	const primary = macOrder.filter((name) => name.startsWith('e2e-'));
	const nuc = nucOrder.filter((name) => name.startsWith('e2e-'));
	expect(primary.slice(0, 3)).toEqual(['e2e-4', 'e2e-5', 'e2e-6']);
	expect(nuc[0]).toBe('e2e-2');
	expect(primary[7]).toBe('e2e-2');
	expect([...primary.slice(0, 3), ...nuc.slice(0, 5)].sort()).toEqual(primary.slice(0, 8).sort());
	expect([...macOrder].sort()).toEqual(names().sort());
	expect([...nucOrder].sort()).toEqual(names().sort());
	expect(order('harbor-mbp-2')[0]).toBe('e2e-1');
});
