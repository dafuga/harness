import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { placeTrackerAutoLaunch } from '../../src/services/projects-sessions/tracker-machine-service/placeTrackerAutoLaunch';

const unitId = 'service.projects-sessions-tracker-machine-service-place-tracker-auto-launch';
const symbol = 'placeTrackerAutoLaunch';
const now = Date.parse('2026-11-30T12:00:00.000Z');
const nowIso = new Date(now).toISOString();

function makeView(samples: unknown[] = [], place = vi.fn()) {
	return { machines: { place }, samples: () => samples, now: () => now };
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId,
			symbol,
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('explicit computer passes through', () => {
	const plan = vi.fn(() => 'planned');
	const place = vi.fn();
	const wrapped = placeTrackerAutoLaunch(plan as never, makeView([], place) as never);
	const fields = { title: 't', computer: ' Harbor-MBP-2 ' };
	const result = wrapped(fields, undefined, 'api');
	expect(result).toBe('planned');
	expect(plan).toHaveBeenCalledWith(fields, undefined, 'api');
	const current = { computer: 'box' };
	wrapped({}, current as never, 'api');
	expect(plan).toHaveBeenLastCalledWith({}, current, 'api');
	expect(place).not.toHaveBeenCalled();
	record('explicit-computer-passes-through', [
		{ name: 'named computer is planned unchanged', input: fields, output: 'planned' },
		{ name: 'current computer passes through', input: { fields: {}, current }, output: 'planned' }
	]);
});

test('desktop work goes to the primary Mac', () => {
	const plan = vi.fn(() => 'planned');
	const place = vi.fn();
	const wrapped = placeTrackerAutoLaunch(plan as never, makeView([], place) as never);
	const fields = { title: 'Check the page in Chrome', computer: 'auto' };
	wrapped(fields, undefined, 'api');
	const placed = { title: 'Check the page in Chrome', computer: 'daniel-primary-mbp' };
	expect(plan).toHaveBeenCalledWith(placed, undefined, 'api');
	expect(place).not.toHaveBeenCalled();
	record('desktop-work-goes-to-the-primary-mac', [
		{ name: 'chrome work with auto goes to primary Mac', input: fields, output: 'planned' }
	]);
});

test('queued launch keeps its target', () => {
	const plan = vi.fn(() => 'planned');
	const wrapped = placeTrackerAutoLaunch(plan as never, makeView() as never);
	const queued = { auto: 'tok', launch_target: 'harbor-mbp-2', computer: 'auto' };
	wrapped({ title: 'Fix a typo' }, queued as never, 'api');
	expect(plan).toHaveBeenLastCalledWith(
		{ title: 'Fix a typo', computer: 'harbor-mbp-2' },
		queued,
		'api'
	);
	const explicit = { auto: 'tok', launch_target: null, computer: 'box' };
	const fields = { title: 'Fix a typo' };
	wrapped(fields, explicit as never, 'api');
	expect(plan).toHaveBeenLastCalledWith(fields, explicit, 'api');
	const fallback = { auto: 'tok', launch_target: null, computer: 'auto' };
	wrapped({ title: 'Fix a typo' }, fallback as never, 'api');
	expect(plan).toHaveBeenLastCalledWith({ title: 'Fix a typo', computer: 'auto' }, fallback, 'api');
	record('queued-launch-keeps-its-target', [
		{
			name: 'launch_target is kept',
			input: queued,
			output: 'planned'
		},
		{ name: 'explicit computer box is kept', input: explicit, output: 'planned' },
		{ name: 'null target falls back to computer', input: fallback, output: 'planned' }
	]);
});

test('local checkout and unplaceable work stay auto', () => {
	const plan = vi.fn(() => 'planned');
	const place = vi.fn();
	const repoFields = { title: 'Write the docs', project: 'harbor', repo: '/r' };
	const wrappedRepo = placeTrackerAutoLaunch(plan as never, makeView([], place) as never);
	wrappedRepo(repoFields, undefined, 'api');
	expect(plan.mock.calls[0]?.[0]).toBe(repoFields);
	const plainFields = { title: 'Write the docs', project: 'harbor' };
	const wrappedNone = placeTrackerAutoLaunch(plan as never, makeView([], place) as never);
	wrappedNone(plainFields, undefined, 'api');
	expect(plan.mock.calls[1]?.[0]).toBe(plainFields);
	expect(place).not.toHaveBeenCalled();
	record('local-checkout-and-unplaceable-work-stay-auto', [
		{ name: 'local repo keeps fields', input: repoFields, output: 'planned' },
		{ name: 'no fresh launcher keeps fields', input: plainFields, output: 'planned' }
	]);
});

function freshSample(node: string) {
	return {
		node,
		at: nowIso,
		runner: {
			enabled: true,
			last_error: null,
			last_tick_at: nowIso,
			capacity: { freeSlots: 1, projects: { harbor: { freeGB: 100, freePct: 40 } } }
		}
	};
}

test('placed node is written into the fields', () => {
	const plan = vi.fn(() => 'planned');
	const placement = {
		ranked: [{ node: 'harbor-mbp-2', fits: true, reasons: ['r'] }],
		needs_cores: 0.25,
		needs_ram_gb: 2
	};
	const place = vi.fn(() => placement);
	const view = makeView([freshSample('harbor-mbp-2')], place);
	const wrapped = placeTrackerAutoLaunch(plan as never, view as never);
	const fields = { title: 'Write the docs', project: 'harbor' };
	wrapped(fields, undefined, 'api');
	const placed = { title: 'Write the docs', project: 'harbor', computer: 'harbor-mbp-2' };
	expect(plan).toHaveBeenCalledWith(placed, undefined, 'api');
	record('placed-node-is-written-into-the-fields', [
		{ name: 'fitting launcher fills in computer', input: fields, output: 'planned' }
	]);
});
