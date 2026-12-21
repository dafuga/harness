import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	clearReleaseClaims,
	releaseClaims,
	runClaimedShards
} from '../scripts/shared-checks/checkReleaseClaims';
import {
	gateCheckVerdict,
	joinReleaseHosts,
	missingSharedParts
} from '../scripts/shared-checks/checkReleaseJoin';
import type { HostResult } from '../scripts/shared-checks/checkRelease.types';
import type { SharedCheck } from '../scripts/shared-checks/sharedCheck.types';
import { withTempDir } from './support/temporary';

const share = '22222222-3333-4444-8555-666666666666';
const signal = new AbortController().signal;
const noSnap = () => Promise.reject(new Error('not used'));

function initPair(root: string) {
	const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
	git('init', '-q', '--bare', 'origin.git');
	git('clone', '-q', 'origin.git', 'mac');
	git('clone', '-q', 'origin.git', 'nuc');
	return { mac: join(root, 'mac'), nuc: join(root, 'nuc') };
}

function makeClaims(repo: string, now: () => number) {
	return releaseClaims({ repo, base: 'b', commit: 'c', tree: 't', share }, noSnap, {
		leaseMs: 500,
		renewMs: 200,
		pollMs: 5,
		now
	});
}

test('a surviving computer reclaims and finishes a lost part after lease expiry', async () => {
	await withTempDir('claim-expiry-', async (root) => {
		const { mac, nuc } = initPair(root);
		let clock = 1_000_000;
		const macClaims = makeClaims(mac, () => clock);
		const nucClaims = makeClaims(nuc, () => clock);
		expect(await nucClaims.claim('hub')).toBeTruthy();
		expect((await macClaims.status!()).taken.has('hub')).toBe(true);
		expect((await macClaims.status!()).done.has('hub')).toBe(false);
		clock += 600;
		expect((await macClaims.status!()).taken.has('hub')).toBe(false);
		const ran: string[] = [];
		const shard = {
			name: 'hub',
			steps: [{ check: { id: 'check:hub', command: ['bun', 'hub'] }, reported: true }]
		};
		await runClaimedShards(
			[shard],
			{ ...macClaims, room: () => Promise.resolve(true) },
			async ({ name }) => void ran.push(name),
			signal
		);
		expect(ran).toEqual(['hub']);
		clock += 100_000;
		expect((await nucClaims.status!()).done.has('hub')).toBe(true);
		expect((await nucClaims.status!()).taken.has('hub')).toBe(true);
		clearReleaseClaims(mac, share);
	});
}, 30_000);

test('a live heartbeat renewal prevents takeover while the owning host is alive', async () => {
	await withTempDir('claim-renew-', async (root) => {
		const { mac, nuc } = initPair(root);
		let clock = 2_000_000;
		const macClaims = makeClaims(mac, () => clock);
		const nucClaims = makeClaims(nuc, () => clock);
		const lease = await nucClaims.claim('static');
		expect(typeof lease).toBe('object');
		clock += 300;
		expect(typeof lease === 'object' && (await lease.renew())).toBe(true);
		clock += 300;
		expect((await macClaims.status!()).taken.has('static')).toBe(true);
		expect(await macClaims.claim('static')).toBe(false);
		clearReleaseClaims(mac, share);
	});
}, 30_000);

test('superseded not-run placeholders from a crashed host do not fail a recovered part', async () => {
	const checks: SharedCheck[] = [
		{ id: 'lint', command: ['bun', 'lint'] },
		{ id: 'check:hub', command: ['bun', 'hub'], browser: true }
	];
	const shards = [
		{ name: 'static', steps: [{ check: checks[0], reported: true }] },
		{ name: 'e2e-1', steps: [{ check: checks[1], reported: true }] }
	];
	const crashed: HostResult = {
		host: 'dcnuc3',
		result: {
			status: 'blocked',
			batch: [],
			elapsedMs: 1,
			checks: [{ id: 'check:hub', source: 'not-run', shard: 'e2e-1', verdict: 'blocked' }]
		}
	};
	const macInitial: HostResult = {
		host: 'mac',
		result: {
			status: 'passed',
			batch: [],
			elapsedMs: 1,
			checks: [{ id: 'lint', source: 'executed', shard: 'static' }]
		}
	};
	expect(missingSharedParts(shards, [macInitial, crashed])).toEqual(['e2e-1']);
	const macRecovery: HostResult = {
		host: 'mac',
		result: {
			status: 'passed',
			batch: [],
			elapsedMs: 1,
			checks: [{ id: 'check:hub', source: 'executed', shard: 'e2e-1' }]
		}
	};
	const joined = joinReleaseHosts(checks, [macInitial, crashed, macRecovery], shards);
	expect(joined.status).toBe('passed');
	expect(await gateCheckVerdict(joined.checks)).toBe('passed');
});

test('a slow claim lets other lease timers run and a racing finish stays final', async () => {
	await withTempDir('claim-push-', async (root) => {
		const { mac, nuc } = initPair(root);
		writeFileSync(join(root, 'origin.git/hooks/pre-receive'), '#!/bin/sh\nsleep 0.2\n', {
			mode: 0o755
		});
		const claims = makeClaims(mac, Date.now);
		const timer = delay(10, 'timer');
		const claim = Promise.resolve(claims.claim('static'));
		const first = await Promise.race([timer, claim.then(() => 'push')]);
		const lease = await claim;
		if (typeof lease !== 'object') throw new Error('Expected a live claim');
		await Promise.all([lease.renew(), lease.finish()]);
		expect((await makeClaims(nuc, Date.now).status!()).done.has('static')).toBe(true);
		expect(await lease.renew()).toBe(false);
		expect(first).toBe('timer');
	});
}, 30000);

test('two concurrent readers see all finished parts after racing renewals', async () => {
	await withTempDir('claim-read-', async (root) => {
		const { mac, nuc } = initPair(root);
		let clock = 1_000;
		const hosts = [mac, nuc].map((repo) => makeClaims(repo, () => clock));
		const parts = Array.from({ length: 18 }, (_, index) => 'part-' + index);
		const leases = await Promise.all(parts.map(async (name, i) => hosts[i % 2].claim(name)));
		clock += 200;
		await Promise.all(
			leases.map(async (lease) => {
				if (typeof lease !== 'object') throw new Error('Expected a live claim');
				await Promise.all([lease.renew(), lease.finish()]);
			})
		);
		clock += 1_000;
		const states = await Promise.all(hosts.map(async (host) => host.status!()));
		for (const state of states) expect(state.done).toEqual(new Set(parts));
	});
}, 30_000);

test('one renewal push preserves a peer takeover and renews the other part', async () => {
	await withTempDir('claim-batch-', async (root) => {
		const { mac, nuc } = initPair(root);
		let clock = 1_000;
		const local = makeClaims(mac, () => clock);
		const peer = makeClaims(nuc, () => clock);
		const third = await local.claim('reports');
		if (typeof third !== 'object') throw new Error('No third lease');
		const first = await local.claim('apps');
		const second = await local.claim('hub');
		if (typeof first !== 'object' || typeof second !== 'object') throw new Error('No leases');
		clock += 600;
		await peer.status!();
		const takeover = await peer.claim('apps');
		if (typeof takeover !== 'object') throw new Error('No takeover');
		await takeover.finish();
		writeFileSync(join(root, 'origin.git/hooks/pre-receive'), '#!/bin/sh\necho push >> count\n', {
			mode: 0o755
		});
		expect(await Promise.all([first.renew(), second.renew(), third.renew()])).toEqual([
			false,
			true,
			true
		]);
		expect(readFileSync(join(root, 'origin.git/count'), 'utf8')).toBe('push\n');
		const state = await peer.status!();
		expect(state.done).toEqual(new Set(['apps']));
		expect(state.taken).toEqual(new Set(['apps', 'hub', 'reports']));
	});
}, 30_000);
