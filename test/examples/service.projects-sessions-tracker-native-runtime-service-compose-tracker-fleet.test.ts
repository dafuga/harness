import { DatabaseSync } from 'node:sqlite';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	chooseTrackerFleetHost,
	composeTrackerFleet
} from '../../src/services/projects-sessions/tracker-native-runtime-service/composeTrackerFleet';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';

const now = 1780000000000;
const base = {
	unitId: 'service.projects-sessions-tracker-native-runtime-service-compose-tracker-fleet',
	symbol: 'composeTrackerFleet',
	evidence: 'examples-cases'
};

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases({ ...base, state, file: `${state}.json` }, cases);
}

function spokeFleet() {
	const options = { node: 'n', role: 'spoke' } as never;
	const machines = { store: {}, localHostWork: vi.fn(() => []) } as never;
	const fleet = composeTrackerFleet({} as never, options, { machines, now: () => now });
	return { options, fleet };
}

test('without-hub-or-links-there-is-no-telemetry', () => {
	const { options, fleet } = spokeFleet();
	expect(fleet.samples).toBeUndefined();
	expect(fleet.tick).toBeUndefined();
	expect(fleet.syncOptions).toBe(options);
	record('without-hub-or-links-there-is-no-telemetry', [
		{ name: 'spoke without links has no tick', input: { role: 'spoke' }, output: { tick: null } }
	]);
});

test('hub-sync-responder-store-is-wrapped', () => {
	const received = { record: vi.fn(), latestSamples: vi.fn(() => ['s']) };
	const options = { node: 'hub', role: 'hub', syncResponder: { machines: received, auth: {} } };
	const machines = { store: {}, ingest: vi.fn(), localHostWork: vi.fn(() => []) };
	const fleet = composeTrackerFleet({} as never, options as never, {
		machines: machines as never,
		now: () => 1
	});
	const wrapped = fleet.syncOptions.syncResponder?.machines;
	expect(wrapped).not.toBe(received);
	expect(fleet.syncOptions.syncResponder?.auth).toBe(options.syncResponder.auth);
	const sample = { node: 'peer', at: '2026-11-30T00:00:00.000Z' };
	wrapped?.record(sample);
	expect(received.record).toHaveBeenCalledWith(sample);
	expect(machines.ingest).toHaveBeenCalledWith([sample]);
	expect(fleet.samples?.()).toEqual(['s']);
	record('hub-sync-responder-store-is-wrapped', [
		{ name: 'peer sample reaches responder and ingest', input: sample, output: { ingested: 1 } }
	]);
});

test('api-options-wrap-plan-launch-only-when-present', () => {
	const { fleet } = spokeFleet();
	const api = { node: 'n', role: 'spoke' } as never;
	expect(fleet.apiOptions(api)).toBe(api);
	const planLaunch = vi.fn(() => 'plan');
	const withPlan = { ...api, planLaunch } as never;
	const result = fleet.apiOptions(withPlan) as { planLaunch: unknown; node: string };
	expect(result).not.toBe(withPlan);
	expect(result.planLaunch).not.toBe(planLaunch);
	expect(result.node).toBe('n');
	record('api-options-wrap-plan-launch-only-when-present', [
		{ name: 'api without plan launch is unchanged', input: api, output: { same: true } },
		{ name: 'api with plan launch is wrapped', input: { node: 'n' }, output: { wrapped: true } }
	]);
});

function hubOptions(extra: Record<string, unknown> = {}) {
	const received = { record: vi.fn(), latestSamples: vi.fn(() => []) };
	const syncResponder = { machines: received, auth: {} };
	return {
		received,
		options: {
			node: 'hub',
			role: 'hub',
			machineSampler: {},
			now: () => now,
			syncResponder,
			...extra
		} as never
	};
}

function hubFleet(options: never, store: unknown) {
	const machines = {
		store,
		ingest: vi.fn(),
		localHostWork: vi.fn(() => []),
		sampleLocal: vi.fn(async () => undefined)
	};
	const runs = { activeLocal: () => [] } as never;
	const fleet = composeTrackerFleet(runs, options, { machines: machines as never, now: () => now });
	return { machines, fleet };
}

test('hub-tick-needs-sampler-and-dispatch', async () => {
	const { received, options } = hubOptions();
	const { fleet } = hubFleet(options, {});
	expect(typeof fleet.tick).toBe('function');
	await fleet.tick?.(new AbortController().signal);
	expect(received.record).toHaveBeenCalledTimes(1);
	record('hub-tick-needs-sampler-and-dispatch', [
		{ name: 'telemetry tick records once', input: { dispatch: false }, output: { records: 1 } }
	]);
	await dispatchingTickResolvesAndAborts();
});

async function dispatchingTickResolvesAndAborts() {
	const { received, options } = hubOptions({ dispatch: {} });
	const database = new DatabaseSync(':memory:');
	// The assignment query also reads the runs table, which the item schema does not create.
	database.exec('CREATE TABLE runs (item_id TEXT, auto_token TEXT)');
	const store = new TrackerPersistenceService(database, 'hub');
	const { fleet } = hubFleet(options, store);
	await expect(fleet.tick?.(new AbortController().signal)).resolves.toBeUndefined();
	expect(received.record).toHaveBeenCalledTimes(1);
	// Aborting while the inner tick runs must reject the wrapped tick.
	const controller = new AbortController();
	// A fresh fleet has no throttle window, so its next tick runs the inner tick.
	const { machines: again, fleet: aborting } = hubFleet(options, store);
	again.sampleLocal.mockImplementationOnce(async () => {
		controller.abort();
		return undefined;
	});
	await expect(aborting.tick?.(controller.signal)).rejects.toThrow();
	record('hub-tick-needs-sampler-and-dispatch', [
		{ name: 'dispatching tick resolves', input: { dispatch: true }, output: { resolved: true } },
		{ name: 'abort during tick rejects', input: { aborted: true }, error: 'aborted' }
	]);
}

test('choose-host-keeps-policy-choice-without-preference', () => {
	const policy = {
		node: 'hub-x',
		chooseHost: vi.fn(() => ({ node: 'harbor-mbp-2', why: 'default' }))
	};
	const choice = { node: 'harbor-mbp-2', why: 'default' };
	const view = { machines: { peerStartHold: vi.fn(() => null) }, samples: () => [], now: () => 1 };
	const choose = chooseTrackerFleetHost(policy as never, view as never);
	expect(choose({ title: 't' } as never, { source: 'due' } as never)).toEqual(choice);
	const requested = { source: 'due', requestedNode: 'harbor-mbp-2' } as never;
	expect(choose({ title: 't' } as never, requested)).toEqual(choice);
	const heldPeer = vi.fn(() => 'no fresh machine sample');
	const heldChoose = chooseTrackerFleetHost(
		policy as never,
		{
			...view,
			machines: { peerStartHold: heldPeer }
		} as never
	);
	const scopes = [
		[{ repo: '/r' }, 'due'],
		[{ sensitive: true }, 'due'],
		[{ title: 't' }, 'manual']
	] as const;
	for (const [item, source] of scopes) {
		expect(heldChoose(item as never, { source, requestedNode: 'harbor-mbp-2' })).toEqual(choice);
	}
	expect(heldPeer).not.toHaveBeenCalled();
	record('choose-host-keeps-policy-choice-without-preference', [
		{ name: 'no preference keeps policy choice', input: { source: 'due' }, output: choice },
		{ name: 'non-portable work ignores held peer', input: { source: 'manual' }, output: choice }
	]);
});

test('choose-host-moves-a-held-mac-preference-to-a-healthy-mac', () => {
	const iso = new Date(now).toISOString();
	const place = vi.fn(() => ({
		ranked: [{ node: 'daniel-primary-mbp', fits: true, reasons: ['ok'] }],
		needs_cores: 0.25,
		needs_ram_gb: 2
	}));
	const peerStartHold = (n: string) => (n === 'harbor-mbp-2' ? 'no fresh machine sample' : null);
	const healthy = {
		node: 'daniel-primary-mbp',
		at: iso,
		runner: {
			enabled: true,
			automatic_enabled: true,
			last_tick_at: iso,
			last_error: null,
			capacity: { freeSlots: 2, projects: { harbor: { freeGB: 100, freePct: 40 } } }
		}
	};
	const policy = {
		node: 'hub-x',
		chooseHost: vi.fn(() => ({ node: 'harbor-mbp-2', why: 'default' }))
	};
	const item = { title: 'Write the docs', project: 'harbor' } as never;
	const scope = { requestedNode: 'harbor-mbp-2', source: 'due' } as never;
	const view = { machines: { peerStartHold, place }, now: () => now, samples: () => [healthy] };
	const choose = chooseTrackerFleetHost(policy as never, view as never);
	expect(choose(item, scope)).toEqual({
		node: 'daniel-primary-mbp',
		why: 'harbor-mbp-2 held (no fresh machine sample); placed on daniel-primary-mbp'
	});
	const kept = chooseTrackerFleetHost(policy as never, { ...view, samples: () => [] } as never);
	expect(kept(item, scope)).toEqual({ node: 'harbor-mbp-2', why: 'no fresh machine sample' });
	record('choose-host-moves-a-held-mac-preference-to-a-healthy-mac', [
		{
			name: 'held Mac hands off to healthy Mac',
			input: { requestedNode: 'harbor-mbp-2' },
			output: { node: 'daniel-primary-mbp' }
		},
		{
			name: 'no healthy Mac keeps the choice',
			input: { requestedNode: 'harbor-mbp-2' },
			output: { node: 'harbor-mbp-2' }
		}
	]);
});
