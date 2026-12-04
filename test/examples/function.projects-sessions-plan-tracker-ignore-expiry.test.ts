/** Calls the expiry planner with stored ignored items and clocks for each required state. */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { planTrackerIgnoreExpiry } from '../../src/utils/projects-sessions/planTrackerIgnoreExpiry';
import type { TrackerIgnoredItem } from '../../src/utils/projects-sessions/planTrackerIgnoreExpiry.types';
import type { TrackerItemClock } from '../../src/utils/projects-sessions/normalizeTrackerItemFields.types';

const recorded = {
	unitId: 'function.projects-sessions-plan-tracker-ignore-expiry',
	symbol: 'planTrackerIgnoreExpiry',
	evidence: 'examples-cases'
};
const now = Date.parse('2026-11-22T02:30:00Z');
const base: TrackerItemClock = { node: 'mac-a', now };
const newYork: TrackerItemClock = { ...base, timeZone: 'America/New_York' };
const item: TrackerIgnoredItem = {
	id: 'ab12cd34ef',
	title: 'Sample item',
	status: 'ignored',
	ignored_prev_status: 'blocked',
	ignored_until: '2026-11-22T02:00:00Z'
};
const back = (status: string) => ({
	status,
	ignored_until: null,
	'note+': `ignore expired; back to ${status}`
});

function expiry(name: string, change: Partial<TrackerIgnoredItem>, clock = base) {
	const next = { ...item, ...change };
	return { name, input: { item: next, clock }, result: planTrackerIgnoreExpiry(next, clock) };
}

function rejection(change: Partial<TrackerIgnoredItem>, clock = base) {
	try {
		planTrackerIgnoreExpiry({ ...item, ...change }, clock);
	} catch (error) {
		const caught = error as Error & { status?: number };
		return { name: caught.name, message: caught.message, status: caught.status };
	}
	throw new Error('expected a rejection');
}

function record(state: string, cases: ReturnType<typeof expiry>[]) {
	recordExampleCases(
		{ ...recorded, state, file: `${state}.json` },
		cases.map(({ name, input, result }) => ({ name, input, output: result ?? null }))
	);
}

test('Unignores an item whose ignore time has passed', () => {
	const cases = [
		expiry('at the exact current time', { ignored_until: '2026-11-22T02:30:00.000Z' }),
		expiry('with an offset time', { ignored_until: '2026-11-22T03:00:00+01:00' })
	];
	for (const entry of cases) expect(entry.result).toEqual(back('blocked'));
	record('unignores-an-item-whose-ignore-time-has-passed', cases);
});

test('Leaves an item whose ignore has not ended', () => {
	const missing: TrackerIgnoredItem = { id: 'ab12cd34ef', title: 'Sample item', status: 'ignored' };
	const cases = [
		expiry('one millisecond ahead', { ignored_until: '2026-11-22T02:30:00.001Z' }),
		expiry('item is not ignored', { status: 'open' }),
		expiry('null expiry', { ignored_until: null }),
		expiry('empty expiry', { ignored_until: '' }),
		{
			name: 'missing expiry',
			input: { item: missing, clock: base },
			result: planTrackerIgnoreExpiry(missing, base)
		},
		expiry('unreadable expiry', { ignored_until: 'soon' })
	];
	for (const entry of cases) expect(entry.result).toBeUndefined();
	record('leaves-an-item-whose-ignore-has-not-ended', cases);
});

test('Ends a date-only ignore at midnight in the clock time zone', () => {
	const summer: TrackerItemClock = { node: 'mac-a', now: Date.parse('2026-06-30T23:00:00Z') };
	const beforeSummerMidnight: TrackerItemClock = {
		...summer,
		now: Date.parse('2026-06-30T22:59:59.999Z')
	};
	const cases = [
		expiry('Lisbon midnight', { ignored_until: '2026-11-22' }),
		expiry('following date in Lisbon', { ignored_until: '2026-11-23' }),
		expiry('New York current date', { ignored_until: '2026-11-22' }, newYork),
		expiry('New York previous date', { ignored_until: '2026-11-21' }, newYork),
		expiry('Lisbon summer midnight', { ignored_until: '2026-07-01' }, summer),
		expiry(
			'one millisecond before summer midnight',
			{ ignored_until: '2026-07-01' },
			beforeSummerMidnight
		),
		expiry('overflowing date', { ignored_until: '2026-13-45' })
	];
	for (const [index, entry] of cases.entries()) {
		if ([0, 3, 4].includes(index)) expect(entry.result).toEqual(back('blocked'));
		else expect(entry.result).toBeUndefined();
	}
	record('ends-a-date-only-ignore-at-midnight-in-the-clock-time-zone', cases);
});

test('Restores the status from before the ignore', () => {
	const cases = [
		expiry('missing earlier status', { ignored_prev_status: null }),
		expiry('earlier status was ignored', { ignored_prev_status: 'ignored' }),
		expiry('restore in progress', { ignored_prev_status: 'in_progress' }),
		expiry('restore done', { ignored_prev_status: 'done' })
	];
	expect(cases[0].result).toEqual(back('open'));
	expect(cases[1].result).toEqual(back('open'));
	expect(cases[2].result).toEqual(back('in_progress'));
	expect(cases[3].result).toEqual({ ...back('done'), remind_at: null });
	record('restores-the-status-from-before-the-ignore', cases);
});

test('Raises the needs-Daniel flag again for an unresolved question', () => {
	const cases = [
		expiry('unresolved numeric flag', { needs_daniel: 1, resolved: 0 }),
		expiry('unresolved boolean flag', { needs_daniel: true }),
		expiry('resolved question', { needs_daniel: 1, resolved: 1 })
	];
	expect(cases[0].result).toEqual({ ...back('blocked'), needs_daniel: 1 });
	expect(cases[1].result).toEqual({ ...back('blocked'), needs_daniel: 1 });
	expect(cases[2].result).toEqual(back('blocked'));
	record('raises-the-needs-daniel-flag-again-for-an-unresolved-question', cases);
});

test('Rejects a bad stored status, a recurring next step or an unknown zone', () => {
	const badStatus = rejection({ ignored_prev_status: 'archived' });
	const recurring = rejection({ every: '0 9 * * *', next_step: 'check the sample' });
	const badZone = rejection({ ignored_until: '2026-11-22' }, { ...base, timeZone: 'Mars/Base' });
	const emptyZone = rejection({ ignored_until: '2026-11-22' }, { ...base, timeZone: '' });
	expect(badStatus).toEqual({
		name: 'Error',
		message: 'status must be open, in_progress, blocked, done or ignored',
		status: 400
	});
	expect(recurring).toEqual({
		name: 'Error',
		message: 'recurring items cannot have a next step',
		status: 400
	});
	expect(badZone.name).toBe('RangeError');
	expect(badZone.status).toBeUndefined();
	expect(emptyZone.name).toBe('RangeError');
	expect(emptyZone.status).toBeUndefined();
	const cases = [
		{
			name: 'unknown earlier status',
			input: { item: { ...item, ignored_prev_status: 'archived' }, clock: base },
			error: badStatus
		},
		{
			name: 'recurring item with next step',
			input: { item: { ...item, every: '0 9 * * *', next_step: 'check the sample' }, clock: base },
			error: recurring
		},
		{
			name: 'unknown time zone',
			input: {
				item: { ...item, ignored_until: '2026-11-22' },
				clock: { ...base, timeZone: 'Mars/Base' }
			},
			error: { name: badZone.name, status: badZone.status }
		},
		{
			name: 'empty time zone',
			input: { item: { ...item, ignored_until: '2026-11-22' }, clock: { ...base, timeZone: '' } },
			error: { name: emptyZone.name, status: emptyZone.status }
		}
	];
	recordExampleCases(
		{
			...recorded,
			state: 'rejects-a-bad-stored-status-a-recurring-next-step-or-an-unknown-zone',
			file: 'rejects-a-bad-stored-status-a-recurring-next-step-or-an-unknown-zone.json'
		},
		cases
	);
});
