import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import type { TrackerPlacement } from '../src/utils/projects-sessions/trackerMachine.types';
import {
	remoteCheckScript,
	routeSharedCheck,
	selectCheckTargets
} from '../scripts/shared-checks/checkRouting';
import {
	allowsE2e,
	checkConcurrency,
	checkSlotWeight
} from '../scripts/shared-checks/checkScheduling';

const commit = 'a'.repeat(40);
const request = {
	id: '11111111-1111-4111-8111-111111111111',
	repo: '/tmp/harness/.git',
	commit,
	item: 'g4bb8d',
	release: false,
	priority: 'normal' as const
};

const overloadedMb2Placement: TrackerPlacement = {
	kind: 'build',
	needs_ram_gb: 4,
	needs_cores: 4,
	recommended: 'daniel-primary-mbp',
	ranked: [
		{
			node: 'daniel-primary-mbp',
			role: 'primary',
			status: 'ok',
			fits: true,
			score: 49,
			reasons: []
		},
		{ node: 'dcnuc3', role: 'other', status: 'ok', fits: true, score: 23, reasons: [] },
		{
			node: 'harbor-mbp-2',
			role: 'runner',
			status: 'overloaded',
			fits: false,
			score: 22,
			reasons: []
		},
		{ node: 'grok-box', role: 'shared', status: 'offline', fits: false, score: null, reasons: [] }
	]
};

test('allows automated E2E on both harbor-mbp-2 and daniel-primary-mbp and parses slot weights', () => {
	expect(allowsE2e({ node: 'daniel-primary-mbp', platform: 'darwin', ci: false })).toBe(true);
	expect(allowsE2e({ node: 'harbor-mbp-2', platform: 'darwin', ci: false })).toBe(true);
	expect(allowsE2e({ node: 'unknown-mac', platform: 'darwin', ci: false })).toBe(false);
	expect(allowsE2e({ node: 'dcnuc3', platform: 'linux', ci: false })).toBe(true);
	expect(checkConcurrency(undefined, {})).toBe(2);
	expect(checkConcurrency(undefined, { HARNESS_SHARED_CHECK_CONCURRENCY: '3' })).toBe(3);
	expect(checkSlotWeight(false, 2)).toBe(1);
	expect(checkSlotWeight(true, 2)).toBe(2);
});

test('routes checks to the least-loaded eligible computer and respects local slot saturation', () => {
	expect(
		selectCheckTargets({
			placement: overloadedMb2Placement,
			localNode: 'harbor-mbp-2',
			localSlotsUsed: 0,
			localCapacity: 2,
			neededSlots: 1,
			release: false
		})
	).toEqual(['daniel-primary-mbp']);

	const bothOk: TrackerPlacement = {
		...overloadedMb2Placement,
		ranked: [
			{ node: 'harbor-mbp-2', role: 'runner', status: 'ok', fits: true, score: 70, reasons: [] },
			overloadedMb2Placement.ranked[0]
		]
	};
	expect(
		selectCheckTargets({
			placement: bothOk,
			localNode: 'harbor-mbp-2',
			localSlotsUsed: 2,
			localCapacity: 2,
			neededSlots: 1,
			release: false
		})
	).toEqual(['daniel-primary-mbp', 'harbor-mbp-2']);
});

test('routeSharedCheck executes on the top eligible peer and avoids recursive routing', () => {
	const routed = routeSharedCheck({
		request,
		localSlotsUsed: 0,
		localCapacity: 2,
		env: {},
		router: {
			localNode: 'harbor-mbp-2',
			place: () => overloadedMb2Placement,
			dispatch: (target) => ({
				target,
				result: { status: 'passed', checks: [], batch: [commit], elapsedMs: 5 }
			})
		}
	});
	expect(routed?.target).toBe('daniel-primary-mbp');
	expect(
		routeSharedCheck({
			request,
			localSlotsUsed: 0,
			localCapacity: 2,
			env: { HARNESS_SHARED_CHECK_ROUTED: '1' },
			router: {
				localNode: 'harbor-mbp-2',
				place: () => overloadedMb2Placement,
				dispatch: () => {
					throw new Error('Should not dispatch recursively');
				}
			}
		})
	).toBeUndefined();
});

test('builds valid remote check scripts and reaps crashed slot owners', () => {
	const script = remoteCheckScript(request, true);
	expect(script).toContain('HARNESS_SHARED_CHECK_ROUTED=1');
	expect(spawnSync('/bin/sh', ['-n'], { input: script }).status).toBe(0);
	expect(remoteCheckScript({ ...request, commit: 'bad; value' }, false)).toBe('exit 75');

	const dir = mkdtempSync(join(tmpdir(), 'harness-slot-reap-'));
	try {
		const queuePath = resolve('scripts/shared-checks/checkQueue.ts');
		const childCode = `
			import { CheckQueue } from ${JSON.stringify(queuePath)};
			const q = new CheckQueue(${JSON.stringify(dir)});
			q.add({ id: 'dead-req', repo: '/tmp/r', commit: 'a'.repeat(40), release: false, priority: 'normal' });
			q.claimNext(() => true);
			process.kill(process.pid, 'SIGKILL');
		`;
		const probeScript = `
			import { spawnSync } from 'node:child_process';
			import { CheckQueue } from ${JSON.stringify(queuePath)};
			spawnSync('bun', ['-e', ${JSON.stringify(childCode)}]);
			const q = new CheckQueue(${JSON.stringify(dir)});
			const active = q.activeSlots();
			const pending = q.pending().map((r) => r.id);
			const claim = q.claimNext(() => true);
			console.log(JSON.stringify({ active, pending, claimed: claim?.batch.map((r) => r.id) }));
			if (claim) q.releaseSlot(claim.runId, claim.locks);
			q.close();
		`;
		const out = spawnSync('bun', ['-e', probeScript], { encoding: 'utf8', timeout: 15_000 });
		expect(out.status).toBe(0);
		expect(JSON.parse(out.stdout)).toEqual({
			active: 0,
			pending: ['dead-req'],
			claimed: ['dead-req']
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
