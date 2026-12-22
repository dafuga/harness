import { expect, it } from 'vitest';
import { timeLine } from '../src/workflows/factory-line/modules/timeLine';

const make = timeLine({
	stages: { pool: 'pool_start', capture: 'capture', units: 'tests', 'merge-change': 'merge' },
	targets: { land: 60 }
});
const run = {
	at: '2026-12-22T12:00:00.000Z',
	item: 'a1',
	kind: 'land',
	what: '#7',
	host: 'mac' as const,
	workers: 4,
	totalMs: 50_000,
	spans: [],
	units: [],
	result: 'pass' as const
};
const span = (name: string, from: number, to: number, unit?: string) => ({
	name,
	startMs: from * 1000,
	elapsedMs: (to - from) * 1000,
	unit
});

it('counts every moment once: the piece that started last owns it', () => {
	const spans = [
		span('units', 5, 45, 'run-units'),
		span('pool', 10, 15),
		span('capture', 15, 35),
		span('capture', 20, 40),
		span('merge-change', 45, 48, 'merge-change')
	];
	const line = make({
		...run,
		spans,
		units: [
			{ unit: 'card-phone', ms: 12_340, reused: false },
			{ unit: 'card-desktop', ms: 0, reused: true }
		]
	});
	expect(line).toEqual({
		at: run.at,
		item: 'a1',
		kind: 'land',
		what: '#7',
		host: 'mac',
		workers: 4,
		units: 2,
		reused: 1,
		total_s: 50,
		stages: { capture: 25, tests: 10, other: 7, pool_start: 5, merge: 3 },
		slowest: [
			{ unit: 'capture', s: 25 },
			{ unit: 'card-phone', s: 12.34 },
			{ unit: 'run-units', s: 10 },
			{ unit: 'pool', s: 5 },
			{ unit: 'merge-change', s: 3 }
		],
		result: 'pass'
	});
});

it('of two pieces that start together the inner one owns the moment', () => {
	for (const spans of [
		[span('units', 0, 50), span('capture', 0, 30)],
		[span('capture', 0, 30), span('units', 0, 50)]
	])
		expect(make({ ...run, spans }).stages).toEqual({ capture: 30, tests: 20 });
});

it('names the slowest stage only when the target is missed', () => {
	const spans = [span('units', 0, 61)];
	expect(make({ ...run, totalMs: 60_000, spans }).over_target).toBeUndefined();
	expect(make({ ...run, totalMs: 61_000, spans }).over_target).toEqual({
		target_s: 60,
		slowest_stage: 'tests'
	});
	expect(make({ ...run, kind: 'page', totalMs: 900_000 }).over_target).toBeUndefined();
});

it('puts unmeasured time under other and ignores what lies outside the run', () => {
	const spans = [span('pool', -5, 2), span('capture', 48, 90), span('unknown', 10, 20)];
	expect(make({ ...run, spans }).stages).toEqual({ other: 46, capture: 2, pool_start: 2 });
	expect(make({ ...run, totalMs: 0 })).toMatchObject({ total_s: 0, stages: {}, slowest: [] });
});

it('refuses bad settings', () => {
	const bad = { stages: {}, targets: { land: 0 } };
	expect(() => timeLine(bad)).toThrow('Invalid time-line settings');
});
