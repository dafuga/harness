import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerRecoveryFailure } from '../../src/services/projects-sessions/tracker-health-service/trackerRecoveryFailure';
import type { TrackerRecoveryStatus } from '../../src/services/projects-sessions/tracker-health-service/recoverTrackerHost.types';

const unitId = 'service.projects-sessions-tracker-health-service-tracker-recovery-failure';
const symbol = 'trackerRecoveryFailure';
const NOW = Date.parse('2026-01-01T01:00:00.000Z');

function ago(ms: number): string {
	return new Date(NOW - ms).toISOString();
}

/** A status whose `mac` runner ticked just over five minutes ago, overridden by `runner`. */
function st(
	runner: Record<string, unknown>,
	extra: Record<string, unknown> = {}
): TrackerRecoveryStatus {
	return {
		autolaunch: {
			enabled: true,
			computers: [
				{ computer: 'mac', state: 'ok', last_tick_at: ago(300001), last_error: null, ...runner }
			]
		},
		...extra
	};
}

test('a tick older than five minutes is a dispatch failure', () => {
	const status = st({});
	const result = trackerRecoveryFailure(status, 'mac', NOW);

	expect(result).toEqual({
		kind: 'dispatch',
		reason: 'launch dispatch has not completed a round-trip for 300 s (no error reported)'
	});
	recordExampleCases(
		{ unitId, symbol, state: 'stalled', evidence: 'examples-cases', file: 'stalled.json' },
		[
			{
				name: 'a mac tick 300001 ms old with no error is a dispatch failure',
				input: { status, node: 'mac', now: NOW },
				output: result
			}
		]
	);
});

test('exactly five minutes is not stalled and the error is truncated to 300 characters', () => {
	const atLimit = trackerRecoveryFailure(st({ last_tick_at: ago(300000) }), 'mac', NOW);
	const long = st({ last_tick_at: ago(600000), last_error: 'e'.repeat(400) });
	const truncated = trackerRecoveryFailure(long, 'mac', NOW);

	expect(atLimit).toBeNull();
	expect(truncated?.reason).toBe(
		'launch dispatch has not completed a round-trip for 600 s (' + 'e'.repeat(300) + ')'
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'boundary-cause',
			evidence: 'examples-cases',
			file: 'boundary-cause.json'
		},
		[
			{
				name: 'a tick exactly 300000 ms old is not a failure',
				input: { last_tick_at: ago(300000), node: 'mac', now: NOW },
				output: atLimit
			},
			{
				name: 'a 600 s stall with a 400-character error keeps only 300 characters',
				input: { last_tick_at: ago(600000), last_error: 'e'.repeat(400), node: 'mac', now: NOW },
				output: truncated
			}
		]
	);
});

test('deliberately stopped or absent dispatch is ignored', () => {
	const cases = [
		{
			name: 'an empty status has no runner',
			input: { status: {} },
			output: trackerRecoveryFailure({}, 'mac', NOW)
		},
		{
			name: 'autolaunch disabled is ignored',
			input: { enabled: false },
			output: trackerRecoveryFailure(
				{ autolaunch: { enabled: false, computers: st({}).autolaunch?.computers } },
				'mac',
				NOW
			)
		},
		{
			name: 'host effects held is ignored',
			input: { native: { host_effects_held: true } },
			output: trackerRecoveryFailure(st({}, { native: { host_effects_held: true } }), 'mac', NOW)
		},
		{
			name: 'a disabled runner is ignored',
			input: { state: 'disabled' },
			output: trackerRecoveryFailure(st({ state: 'disabled' }), 'mac', NOW)
		},
		{
			name: 'an unknown runner is ignored',
			input: { state: 'unknown' },
			output: trackerRecoveryFailure(st({ state: 'unknown' }), 'mac', NOW)
		},
		{
			name: 'a runner absent for the queried node is ignored',
			input: { node: 'other' },
			output: trackerRecoveryFailure(st({}), 'other', NOW)
		}
	];

	for (const { output } of cases) expect(output).toBeNull();
	expect(cases).toHaveLength(6);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'not-dispatching',
			evidence: 'examples-cases',
			file: 'not-dispatching.json'
		},
		cases
	);
});

test('a recent service start gets the same grace as a fresh tick', () => {
	const recentStart = trackerRecoveryFailure(
		st({ last_tick_at: ago(900000) }, { started_at: ago(1000) }),
		'mac',
		NOW
	);
	const oldStart = trackerRecoveryFailure(
		st({ last_tick_at: null }, { started_at: ago(400000) }),
		'mac',
		NOW
	);

	expect(recentStart).toBeNull();
	expect(oldStart?.reason).toBe(
		'launch dispatch has not completed a round-trip for 400 s (no error reported)'
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'startup-grace',
			evidence: 'examples-cases',
			file: 'startup-grace.json'
		},
		[
			{
				name: 'a service started 1 s ago is inside grace despite a stale tick',
				input: { started_at: ago(1000), last_tick_at: ago(900000), node: 'mac', now: NOW },
				output: recentStart
			},
			{
				name: 'a service started 400 s ago with no tick is stalled',
				input: { started_at: ago(400000), last_tick_at: null, node: 'mac', now: NOW },
				output: oldStart
			}
		]
	);
});

test('an unparsable time gives no verdict', () => {
	const missing = trackerRecoveryFailure(st({ last_tick_at: null }), 'mac', NOW);
	const garbage = trackerRecoveryFailure(
		st({ last_tick_at: 'garbage' }, { started_at: 'bad' }),
		'mac',
		NOW
	);

	expect(missing).toBeNull();
	expect(garbage).toBeNull();
	recordExampleCases(
		{ unitId, symbol, state: 'no-instant', evidence: 'examples-cases', file: 'no-instant.json' },
		[
			{
				name: 'a null tick with no started_at has no instant',
				input: { last_tick_at: null, node: 'mac', now: NOW },
				output: missing
			},
			{
				name: 'unparsable tick and start times have no instant',
				input: { last_tick_at: 'garbage', started_at: 'bad', node: 'mac', now: NOW },
				output: garbage
			}
		]
	);
});
