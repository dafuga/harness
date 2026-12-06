import { planDigestAlertTick } from '../../src/helpers/attention-timing/planDigestAlertTick';
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'helper.attention-timing-plan-digest-alert-tick';
const symbol = 'planDigestAlertTick';
const evidence = 'examples-cases';
const items = [
	{ id: 'fresh1', agent: 'worker', question: 'Review the queue', needs_daniel: true },
	{ id: 'seen1', agent: 'worker', title: 'Earlier question', needs_daniel: true },
	{ id: 'closed-3', title: 'Finished', status: 'done', needs_daniel: true }
];
const seenIds = ['seen1'];

test('Plans a daytime tick from open unseen flags', () => {
	const input = {
		nowMs: Date.parse('2026-01-15T12:00:00+00:00'),
		mode: 'tick' as const,
		items,
		seenIds
	};
	const output = planDigestAlertTick(input);
	expect(output.flaggedCount).toBe(2);
	expect(output.newIds).toEqual(['fresh1']);
	expect(output.nextSeenIds).toEqual(['fresh1', 'seen1']);
	expect(output.message).toContain('12:00 Lisbon');
	expect(output.message).toContain('[fresh1] worker: Review the queue');
	expect(output.nextTickAtMs).toBe(input.nowMs + 30 * 60 * 1000);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'plans-a-daytime-tick-from-open-unseen-flags',
			evidence,
			file: 'plans-a-daytime-tick-from-open-unseen-flags.json'
		},
		[{ name: 'daytime-tick', input, output }]
	);
});

test('Holds a normal tick in quiet hours', () => {
	const input = {
		nowMs: Date.parse('2026-01-15T23:00:00+00:00'),
		mode: 'tick' as const,
		items,
		seenIds
	};
	const output = planDigestAlertTick(input);
	expect(output.quietHeld).toBe(true);
	expect(output.message).toBeNull();
	expect(output.nextSeenIds).toBeNull();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'holds-a-normal-tick-in-quiet-hours',
			evidence,
			file: 'holds-a-normal-tick-in-quiet-hours.json'
		},
		[{ name: 'quiet-hours-tick', input, output }]
	);
});

test('Initializes silently and dry-runs without persistence', () => {
	const base = { nowMs: Date.parse('2026-01-15T12:00:00+00:00'), items, seenIds };
	const initInput = { ...base, mode: 'init' as const };
	const initOutput = planDigestAlertTick(initInput);
	expect(initOutput.message).toBeNull();
	expect(initOutput.nextSeenIds).toEqual(['fresh1', 'seen1']);
	const dryRunInput = { ...base, mode: 'dry-run' as const };
	const dryRunOutput = planDigestAlertTick(dryRunInput);
	expect(dryRunOutput.message).toContain('[fresh1] worker: Review the queue');
	expect(dryRunOutput.nextSeenIds).toBeNull();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'initializes-silently-and-dry-runs-without-persistence',
			evidence,
			file: 'initializes-silently-and-dry-runs-without-persistence.json'
		},
		[
			{ name: 'init', input: initInput, output: initOutput },
			{ name: 'dry-run', input: dryRunInput, output: dryRunOutput }
		]
	);
});

test('Does not persist when the Tracker read failed', () => {
	const input = {
		nowMs: Date.parse('2026-01-15T12:00:00+00:00'),
		mode: 'tick' as const,
		items: null,
		seenIds
	};
	const output = planDigestAlertTick(input);
	expect(output.message).toContain('Local tracker unreachable this tick.');
	expect(output.flaggedCount).toBe(0);
	expect(output.newIds).toEqual([]);
	expect(output.nextSeenIds).toBeNull();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'does-not-persist-when-the-tracker-read-failed',
			evidence,
			file: 'does-not-persist-when-the-tracker-read-failed.json'
		},
		[{ name: 'unreadable-tracker', input, output }]
	);
});
