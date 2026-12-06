import { spawnSync } from 'node:child_process';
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

	expect(
		selectCheckTargets({
			placement: bothOk,
			localNode: 'harbor-mbp-2',
			localSlotsUsed: 1,
			localCapacity: 2,
			neededSlots: 2,
			release: true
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

test('builds valid remote check scripts', () => {
	const script = remoteCheckScript(request, true);
	expect(script).toContain('HARNESS_SHARED_CHECK_ROUTED=1');
	expect(script).toContain('ln -s "$repo/node_modules" node_modules');
	expect(script).not.toMatch(/\nexec /);
	expect(spawnSync('/bin/sh', ['-n'], { input: script }).status).toBe(0);
	expect(remoteCheckScript({ ...request, commit: 'bad; value' }, false)).toBe('exit 75');
});

test('routeSharedCheck falls back when the top computer goes offline mid-routing', () => {
	const bothOk: TrackerPlacement = {
		...overloadedMb2Placement,
		ranked: [
			overloadedMb2Placement.ranked[0],
			{ node: 'harbor-mbp-2', role: 'runner', status: 'ok', fits: true, score: 35, reasons: [] }
		]
	};
	const attempted: string[] = [];
	const fallback = routeSharedCheck({
		request,
		localSlotsUsed: 0,
		localCapacity: 2,
		env: {},
		router: {
			localNode: 'dcnuc3',
			place: () => bothOk,
			dispatch: (target) => {
				attempted.push(target);
				if (target === 'daniel-primary-mbp') return undefined;
				return {
					target,
					result: { status: 'passed', checks: [], batch: [commit], elapsedMs: 5 }
				};
			}
		}
	});
	expect(attempted).toEqual(['daniel-primary-mbp', 'harbor-mbp-2']);
	expect(fallback?.target).toBe('harbor-mbp-2');

	const localFallback = routeSharedCheck({
		request,
		localSlotsUsed: 0,
		localCapacity: 2,
		env: {},
		router: {
			localNode: 'harbor-mbp-2',
			place: () => bothOk,
			dispatch: () => undefined
		}
	});
	expect(localFallback).toBeUndefined();
});
