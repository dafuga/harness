import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerDesktopLaunchHost,
	trackerLaunchPlacement
} from '../../src/services/projects-sessions/tracker-machine-service/trackerLaunchPlacement';

const now = 1780000000000;
const iso = (ms: number) => new Date(ms).toISOString();
const unit = 'service.projects-sessions-tracker-machine-service-tracker-launch-placement';

function record(state: string, cases: Array<{ name: string; input: unknown; output: unknown }>) {
	recordExampleCases(
		{
			unitId: unit,
			symbol: 'trackerLaunchPlacement',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

function sampleFor(node: string, overrides: Record<string, unknown> = {}) {
	return {
		node,
		at: iso(now),
		runner: {
			enabled: true,
			last_tick_at: iso(now),
			last_error: null,
			capacity: { freeSlots: 2, projects: { harbor: { freeGB: 100, freePct: 40 } } }
		},
		...overrides
	};
}

function viewWith(samples: unknown[], place = vi.fn()) {
	return { machines: { place }, samples: () => samples, now: () => now } as never;
}

test('local checkout or missing project is not placed', () => {
	const place = vi.fn();
	const view = viewWith([], place);
	expect(
		trackerLaunchPlacement({ title: 'x', project: 'harbor', repo: '/r' }, view)
	).toBeUndefined();
	expect(trackerLaunchPlacement({ title: 'x' }, view)).toBeUndefined();
	expect(place).not.toHaveBeenCalled();
	record('local-checkout-or-missing-project-is-not-placed', [
		{ name: 'repo task', input: { title: 'x', project: 'harbor', repo: '/r' }, output: null },
		{ name: 'no project', input: { title: 'x' }, output: null }
	]);
});

test('stale, disabled, errored or full launchers are ignored', () => {
	const place = vi.fn();
	const base = sampleFor('daniel-primary-mbp');
	const variants: Array<[string, unknown[]]> = [
		['no samples', []],
		['stale sample', [sampleFor('daniel-primary-mbp', { at: iso(now - 121_000) })]],
		['runner disabled', [{ ...base, runner: { ...base.runner, enabled: false } }]],
		['runner errored', [{ ...base, runner: { ...base.runner, last_error: 'boom' } }]],
		['stale tick', [{ ...base, runner: { ...base.runner, last_tick_at: iso(now - 121_000) } }]],
		[
			'no free slots',
			[
				{
					...base,
					runner: {
						...base.runner,
						capacity: { freeSlots: 0, projects: base.runner.capacity.projects }
					}
				}
			]
		],
		[
			'project not mapped',
			[{ ...base, runner: { ...base.runner, capacity: { freeSlots: 2, projects: {} } } }]
		]
	];
	const item = { title: 'Write the docs', project: 'harbor' };
	for (const [, samples] of variants) {
		expect(trackerLaunchPlacement(item, viewWith(samples, place))).toBeUndefined();
	}
	expect(place).not.toHaveBeenCalled();
	record(
		'no-fresh-launcher-with-a-free-slot-means-undefined',
		variants.map(([name]) => ({ name, input: item, output: null }))
	);
});

test('places on the best fitting launcher', () => {
	const place = vi.fn(() => ({
		ranked: [
			{ node: 'harbor-mbp-2', fits: false, reasons: ['no'] },
			{ node: 'daniel-primary-mbp', fits: true, reasons: ['r1', 'r2', 'r3'] }
		],
		needs_cores: 0.25,
		needs_ram_gb: 2
	}));
	const samples = [sampleFor('daniel-primary-mbp')];
	const result = trackerLaunchPlacement(
		{ title: 'Write the docs', project: 'Harbor' },
		viewWith(samples, place)
	);
	expect(result?.node).toBe('daniel-primary-mbp');
	expect(result?.demand).toEqual({ cores: 0.25, ramGB: 2 });
	expect(result?.why).toMatch(/^(heavy|light|normal) \w+ work; r1; r2$/);
	expect(place).toHaveBeenCalledWith(
		expect.objectContaining({
			sessionSlots: new Map([['daniel-primary-mbp', 2]]),
			agentSession: expect.any(Boolean)
		})
	);
	record('places-on-the-best-fitting-launcher', [
		{
			name: 'best fitting node',
			input: { title: 'Write the docs', project: 'Harbor' },
			output: { node: result?.node, demand: result?.demand, why: result?.why }
		}
	]);
});

test('reserved sessions reduce free launcher slots', () => {
	const samples = [sampleFor('daniel-primary-mbp')];
	const item = { title: 'Write the docs', project: 'harbor' };
	const fullPlace = vi.fn();
	const full = new Map([['daniel-primary-mbp', { cores: 1, ramGB: 2, sessions: 2 }]]);
	expect(trackerLaunchPlacement(item, viewWith(samples, fullPlace), full)).toBeUndefined();
	expect(fullPlace).not.toHaveBeenCalled();

	const partialPlace = vi.fn(() => ({ ranked: [], needs_cores: 0, needs_ram_gb: 0 }));
	const partial = new Map([['daniel-primary-mbp', { cores: 1, ramGB: 2, sessions: 1 }]]);
	trackerLaunchPlacement(item, viewWith(samples, partialPlace), partial);
	expect(partialPlace).toHaveBeenCalledWith(
		expect.objectContaining({
			sessionSlots: new Map([['daniel-primary-mbp', 1]]),
			reserved: partial
		})
	);
	record('reservations-reduce-free-slots', [
		{ name: 'two reserved leave none', input: item, output: null },
		{
			name: 'one reserved leaves one',
			input: item,
			output: { sessionSlots: [['daniel-primary-mbp', 1]] }
		}
	]);
});

test('desktop work is pinned to the primary Mac', () => {
	expect(trackerDesktopLaunchHost({ title: 'Check the page in Chrome' })).toBe(
		'daniel-primary-mbp'
	);
	expect(trackerDesktopLaunchHost({ title: 'Fix a typo' })).toBeUndefined();
	const place = vi.fn(() => ({ ranked: [], needs_cores: 0, needs_ram_gb: 0 }));
	const samples = [sampleFor('harbor-mbp-2'), sampleFor('daniel-primary-mbp')];
	trackerLaunchPlacement(
		{ title: 'Check the page in Chrome', project: 'harbor' },
		viewWith(samples, place)
	);
	expect(place).toHaveBeenCalledWith(
		expect.objectContaining({ sessionSlots: new Map([['daniel-primary-mbp', 2]]) })
	);
	record('desktop-work-is-pinned-to-the-primary-mac', [
		{
			name: 'chrome pinned',
			input: { title: 'Check the page in Chrome' },
			output: { host: 'daniel-primary-mbp' }
		},
		{ name: 'typo not pinned', input: { title: 'Fix a typo' }, output: { host: null } }
	]);
});
