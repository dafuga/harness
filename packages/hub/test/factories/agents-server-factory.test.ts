import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, vi } from 'vitest';
import { validateFactorySpec } from '../../../factory-runtime/src/index';
import {
	AgentsServerFactory,
	controlPayload,
	projectAgentLiveStatus
} from '../../src/lib/factories/AgentsServerFactory';

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const target = { actor: 'owner', account: 'account', task: 'task', host: 'mac', run: 'mac#42' };
const scope = {
	...target,
	correlation: 'operation',
	allowed: ['start', 'pause', 'resume', 'status'],
	online: true,
	state: 'running',
	position: 7
} as const;
const body = { ...target, correlation: 'operation', action: 'pause' };
const ack = { ...body, state: 'paused', position: 7 };
const unreadable = Object.defineProperty({ ...ack }, 'position', {
	get() {
		throw new Error('unreadable position');
	}
});

test('AgentsServerFactory design spec is valid and covers the seven contracted steps', () => {
	const spec = JSON.parse(
		readFileSync(resolve(REPO_ROOT, 'designs/factories/AgentsServerFactory/factory.json'), 'utf8')
	);
	expect(validateFactorySpec(spec)).toMatchObject({ valid: true, errors: [] });
	expect(spec.name).toBe('AgentsServerFactory');
	expect(spec.steps).toHaveLength(7);
});

test.each([
	'actor',
	'account',
	'task',
	'host',
	'run',
	'correlation',
	'action',
	'position',
	'state'
])('reject receipt with wrong %s', async (key) => {
	const other: Record<string, unknown> = {
		run: 'mac#43',
		action: 'resume',
		position: 6,
		state: 'running'
	};
	expect(
		await AgentsServerFactory(body, scope, async () => ({ ...ack, [key]: other[key] ?? 'other' }))
	).toEqual({ status: 'unconfirmed' });
});

test('refuse invalid scope, injected commands, stale run and invalid transitions before IO', async () => {
	const host = vi.fn();
	for (const patch of [
		{ actor: 'other' },
		{ account: 'other' },
		{ task: 'other' },
		{ host: 'other' },
		{ run: 'mac#1' },
		{ correlation: '' },
		{ correlation: 'stale' },
		{ command: 'cmd' },
		{ receipt: ack },
		{ task: '../x' },
		{ action: 'resume' },
		{ action: 'start' }
	]) {
		expect(await AgentsServerFactory({ ...body, ...patch }, scope, host)).toEqual({
			status: 'denied'
		});
	}
	expect(await AgentsServerFactory(body, { ...scope, allowed: [] }, host)).toEqual({
		status: 'denied'
	});
	expect(host).not.toHaveBeenCalled();
});

test('offline and stalled states preserve position without sending a command', async () => {
	const host = vi.fn();
	expect(
		await AgentsServerFactory(
			{ ...body, action: 'start' },
			{ ...scope, state: 'ready', online: false },
			host
		)
	).toEqual({ status: 'waiting-for-computer', host: 'mac', run: 'mac#42', position: 7 });
	expect(
		await AgentsServerFactory({ ...body, action: 'status' }, { ...scope, state: 'stalled' }, host)
	).toEqual({ status: 'stalled', run: 'mac#42', position: 7 });
	expect(host).not.toHaveBeenCalled();
});

test.each([
	['start', 'ready', 'running'],
	['pause', 'running', 'paused'],
	['resume', 'paused', 'running'],
	['resume', 'stalled', 'running'],
	['status', 'running', 'running']
] as const)('%s from %s requires bound receipt', async (action, state, next) => {
	const host = vi.fn(async (intent) => ({ ...intent, state: next }));
	expect(await AgentsServerFactory({ ...body, action }, { ...scope, state }, host)).toEqual({
		status: next,
		run: 'mac#42',
		position: 7
	});
	expect(host).toHaveBeenCalledWith({ ...body, action, position: 7 });
});

test('never report success on missing, failed or unavailable receipts', async () => {
	expect(await AgentsServerFactory(body, scope, async () => unreadable)).toEqual({
		status: 'unconfirmed'
	});
	expect(await AgentsServerFactory(body, scope, async () => null)).toEqual({
		status: 'unconfirmed'
	});
	expect(
		await AgentsServerFactory(body, scope, async () => ({ ...ack, state: 'failed' }))
	).toMatchObject({ status: 'failed' });
	expect(
		await AgentsServerFactory(body, scope, async () => {
			throw new Error('private');
		})
	).toEqual({ status: 'unavailable' });
	expect(
		await AgentsServerFactory(body, scope, async () => ({
			...ack,
			position: Number.MAX_SAFE_INTEGER + 1
		}))
	).toEqual({ status: 'unconfirmed' });
});

test('replays stored receipt after state transition or offline without IO', async () => {
	const host = vi.fn();
	const paused = { ...scope, state: 'paused', online: false, receipt: ack } as const;
	expect(await AgentsServerFactory(body, paused, host)).toEqual({
		status: 'paused',
		run: 'mac#42',
		position: 7
	});
	expect(await AgentsServerFactory(body, { ...paused, allowed: [] }, host)).toEqual({
		status: 'denied'
	});
	expect(await AgentsServerFactory(body, { ...paused, receipt: unreadable }, host)).toEqual({
		status: 'unconfirmed'
	});
	expect(await AgentsServerFactory(body, { ...paused, receipt: null }, host)).toEqual({
		status: 'unconfirmed'
	});
	expect(
		await AgentsServerFactory(body, { ...paused, receipt: { ...ack, correlation: 'other' } }, host)
	).toEqual({ status: 'unconfirmed' });
	expect(host).not.toHaveBeenCalled();
});

test('aligns host grammar with run prefix and validates controlPayload', async () => {
	const host = vi.fn();
	for (const badHost of ['mac:1', 'host@lab']) {
		expect(
			await AgentsServerFactory(
				{ ...body, host: badHost, run: `${badHost}#42` },
				{ ...scope, host: badHost, run: `${badHost}#42` },
				host
			)
		).toEqual({ status: 'denied' });
	}
	expect(host).not.toHaveBeenCalled();
	expect(
		controlPayload({
			method: 'pauseRun',
			requestId: '8775318f-d765-4e78-9d40-6cb92e1f6b11',
			input: { runId: 'mac#42', position: 7 }
		})
	).toEqual({ runId: 'mac#42', position: 7 });
	expect(
		controlPayload({ method: 'pauseRun', requestId: 'bad', input: { runId: 'mac#42' } })
	).toBeUndefined();
});

test('projects live status without sample fallback, naming asleep computer and keeping stalled place', () => {
	expect(projectAgentLiveStatus(target, { runs: [], runFeed: [], machines: [] })).toEqual({
		status: 'missing',
		host: 'mac',
		run: 'mac#42',
		position: null
	});
	const run = { ...target, state: 'running' as const, position: 5 };
	const feed = [
		{ run: 'mac#42', state: 'stalled' as const, position: 9, updatedAt: '2027-01-15T09:05:00Z' },
		{ run: 'mac#99', state: 'paused' as const, position: 99, updatedAt: '2027-01-15T09:06:00Z' }
	];
	expect(
		projectAgentLiveStatus(target, {
			runs: [run],
			runFeed: feed,
			machines: [{ host: 'mac', asleep: false, lastSeenAt: '2027-01-15T09:05:00Z' }]
		})
	).toEqual({
		status: 'stalled',
		host: 'mac',
		run: 'mac#42',
		position: 9,
		lastSeenAt: '2027-01-15T09:05:00Z'
	});
	expect(
		projectAgentLiveStatus(target, {
			runs: [run],
			runFeed: feed,
			machines: [{ host: 'mac', asleep: true, lastSeenAt: '2027-01-15T09:00:00Z' }]
		})
	).toEqual({
		status: 'waiting-for-computer',
		host: 'mac',
		run: 'mac#42',
		position: 9,
		lastSeenAt: '2027-01-15T09:00:00Z'
	});
});
