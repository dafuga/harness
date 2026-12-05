import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerRecoveryFailure } from '../../src/services/projects-sessions/tracker-health-service/trackerRecoveryFailure';

const NOW = Date.parse('2026-01-01T01:00:00.000Z');

function ago(ms: number): string {
	return new Date(NOW - ms).toISOString();
}

function st(runner: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
	return {
		autolaunch: {
			enabled: true,
			computers: [
				{
					computer: 'mac',
					state: 'ok',
					last_tick_at: ago(300001),
					last_error: null,
					...runner
				}
			]
		},
		...extra
	} as never;
}

function record(state: string, name: string, input: unknown, output: unknown) {
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-health-service-tracker-recovery-failure',
			symbol: 'trackerRecoveryFailure',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name, input, output: output as never }]
	);
}

test('a tick older than five minutes is a dispatch failure', () => {
	const status = st({});
	const verdict = trackerRecoveryFailure(status, 'mac', NOW);
	expect(verdict).toEqual({
		kind: 'dispatch',
		reason: 'launch dispatch has not completed a round-trip for 300 s (no error reported)'
	});
	record('stalled', 'tick 300001 ms old', { node: 'mac' }, verdict);
});

test('exactly five minutes passes and the error is truncated', () => {
	expect(trackerRecoveryFailure(st({ last_tick_at: ago(300000) }), 'mac', NOW)).toBeNull();
	const longError = 'e'.repeat(400);
	const verdict = trackerRecoveryFailure(
		st({ last_tick_at: ago(600000), last_error: longError }),
		'mac',
		NOW
	);
	expect(verdict?.reason).toBe(
		`launch dispatch has not completed a round-trip for 600 s (${'e'.repeat(300)})`
	);
	record('boundary-cause', 'error truncated to 300 characters', { node: 'mac' }, verdict);
});

test('deliberately stopped or absent dispatch is ignored', () => {
	const disabled = {
		autolaunch: {
			enabled: false,
			computers: (st({}) as { autolaunch: { computers: unknown } }).autolaunch.computers
		}
	};
	const cases = [
		['empty status', {}],
		['autolaunch disabled', disabled],
		['host effects held', st({}, { native: { host_effects_held: true } })],
		['runner disabled', st({ state: 'disabled' })],
		['runner unknown', st({ state: 'unknown' })]
	] as const;
	for (const [, status] of cases) {
		expect(trackerRecoveryFailure(status as never, 'mac', NOW)).toBeNull();
	}
	expect(trackerRecoveryFailure(st({}), 'other', NOW)).toBeNull();
	record('not-dispatching', 'other node is not dispatching', { node: 'other' }, null);
});

test('a recent service start gets the same grace', () => {
	expect(
		trackerRecoveryFailure(st({ last_tick_at: ago(900000) }, { started_at: ago(1000) }), 'mac', NOW)
	).toBeNull();
	const verdict = trackerRecoveryFailure(
		st({ last_tick_at: null }, { started_at: ago(400000) }),
		'mac',
		NOW
	);
	expect(verdict?.reason).toBe(
		'launch dispatch has not completed a round-trip for 400 s (no error reported)'
	);
	record('startup-grace', 'start 400 s ago with no tick', { node: 'mac' }, verdict);
});

test('no parsable time means no verdict', () => {
	expect(trackerRecoveryFailure(st({ last_tick_at: null }), 'mac', NOW)).toBeNull();
	expect(
		trackerRecoveryFailure(st({ last_tick_at: 'garbage' }, { started_at: 'bad' }), 'mac', NOW)
	).toBeNull();
	record('no-instant', 'unparsable ticks and start', { node: 'mac' }, null);
});
