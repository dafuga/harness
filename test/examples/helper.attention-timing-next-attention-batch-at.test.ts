/**
 * Examples for nextAttentionBatchAt: fixed instants, recorded results or thrown errors, same values asserted.
 */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import type { AttentionBatchTiming } from '../../src/helpers/attention-timing/attentionTiming.types';
import { nextAttentionBatchAt } from '../../src/helpers/attention-timing/nextAttentionBatchAt';

const recorded = {
	unitId: 'helper.attention-timing-next-attention-batch-at',
	symbol: 'nextAttentionBatchAt',
	evidence: 'examples-cases'
};

const utc = (hm: string, dayOfMonth = 22): string => `2026-11-${dayOfMonth}T${hm}:00.000Z`;
const day = (hm: string): number => Date.parse(utc(hm));
const sends = (cases: { output: unknown }[]): string[] =>
	cases.map((c) => new Date(c.output as number).toISOString());

const base: AttentionBatchTiming = {
	nowMs: day('12:00'),
	windowMs: 15 * 60_000,
	paused: false,
	forced: false,
	lastAttemptMs: null,
	pending: [{ kind: 'done', createdAtMs: day('11:50') }],
	urgentKinds: ['needs_daniel'],
	windowAlignedKinds: ['launch_wait'],
	quietHold: true,
	quiet: { tz: 'Europe/Lisbon', start: '22:00', end: '08:00' }
};
const line = (kind: string, hm: string) => ({ kind, createdAtMs: day(hm) });
const lateDone = [line('done', '21:50')];
const urgentPair = [line('done', '11:50'), line('needs_daniel', '11:59')];
const urgentMid = [line('needs_daniel', '11:59')];
const urgentNight = [line('needs_daniel', '22:59')];
const alignedFirst = [line('launch_wait', '11:50')];
const doneThenLaunch = [line('done', '11:50'), line('launch_wait', '11:51')];
const zeroWindow = { windowMs: 0, pending: alignedFirst };
const badQuiet = { tz: 'UTC', start: 'x', end: '08:00' };
const quietOff = { quiet: badQuiet, quietHold: false };

function batchCase(name: string, change: Partial<AttentionBatchTiming>) {
	const timing = { ...base, ...change };
	return { name, input: { timing }, output: nextAttentionBatchAt(timing) };
}

function rejection(call: () => unknown): { name: string; message: string } {
	try {
		call();
	} catch (error) {
		if (error instanceof Error) {
			return { name: error.name, message: error.message };
		}
	}
	throw new Error('expected a rejection');
}

// Intl RangeError messages differ between Bun and Node, so only the name is recorded.
function intlCase(name: string, change: Partial<AttentionBatchTiming>) {
	const timing = { ...base, ...change };
	const thrown = rejection(() => nextAttentionBatchAt(timing));
	return { name, input: { timing }, error: { name: thrown.name } };
}

function unitCase(name: string, change: Partial<AttentionBatchTiming>) {
	const timing = { ...base, ...change };
	return { name, input: { timing }, error: rejection(() => nextAttentionBatchAt(timing)) };
}

test('Sends one window after the first queued line', () => {
	const cases = [
		batchCase('queued 11:50, no earlier attempt', {}),
		batchCase('last attempt 11:58 delays the send', { lastAttemptMs: day('11:58') }),
		batchCase('last attempt 11:00 leaves the window', { lastAttemptMs: day('11:00') }),
		batchCase('an instant already past still returns', { nowMs: day('13:00') })
	];
	expect(sends(cases)).toEqual([utc('12:05'), utc('12:13'), utc('12:05'), utc('12:05')]);
	recordExampleCases(
		{
			...recorded,
			state: 'sends-one-window-after-the-first-queued-line',
			file: 'sends-one-window-after-the-first-queued-line.json'
		},
		cases
	);
});

test('Returns null when nothing is queued or sending is paused', () => {
	const cases = [
		batchCase('empty queue', { pending: [] }),
		batchCase('paused with a queued line', { paused: true }),
		batchCase('paused beats a forced catch-up', { paused: true, forced: true }),
		batchCase('forced catch-up with an empty queue', { pending: [], forced: true })
	];
	for (const c of cases) expect(c.output).toBeNull();
	recordExampleCases(
		{
			...recorded,
			state: 'returns-null-when-nothing-is-queued-or-sending-is-paused',
			file: 'returns-null-when-nothing-is-queued-or-sending-is-paused.json'
		},
		cases
	);
});

test('Sends now for a forced catch-up, even in quiet hours', () => {
	const cases = [
		batchCase('forced catch-up sends at nowMs', { forced: true }),
		batchCase('forced in quiet hours still sends now', { forced: true, nowMs: day('23:00') })
	];
	expect(sends(cases)).toEqual([utc('12:00'), utc('23:00')]);
	recordExampleCases(
		{
			...recorded,
			state: 'sends-now-for-a-forced-catch-up-even-in-quiet-hours',
			file: 'sends-now-for-a-forced-catch-up-even-in-quiet-hours.json'
		},
		cases
	);
});

test('Sends urgent kinds now unless quiet hours hold them', () => {
	const nightUrgent = { pending: urgentNight, nowMs: day('23:00') };
	const recentUrgent = { pending: urgentMid, lastAttemptMs: day('11:59') };
	const cases = [
		batchCase('any urgent line in the queue sends now', { pending: urgentPair }),
		batchCase('last attempt ignored for urgent', recentUrgent),
		batchCase('urgent line in quiet hours waits for morning', nightUrgent),
		batchCase('quiet hold off sends the urgent line now', { ...nightUrgent, quietHold: false })
	];
	expect(sends(cases)).toEqual([utc('12:00'), utc('12:00'), utc('08:00', 23), utc('23:00')]);
	recordExampleCases(
		{
			...recorded,
			state: 'sends-urgent-kinds-now-unless-quiet-hours-hold-them',
			file: 'sends-urgent-kinds-now-unless-quiet-hours-hold-them.json'
		},
		cases
	);
});

test('Snaps a window-aligned first line to the next window boundary', () => {
	const alignedLate = { pending: alignedFirst, lastAttemptMs: day('11:55') };
	const cases = [
		batchCase('aligned first line snaps up to 12:00', { pending: alignedFirst }),
		batchCase('boundary line stays at 11:45', { pending: [line('launch_wait', '11:45')] }),
		batchCase('only the first line kind counts', { pending: doneThenLaunch }),
		batchCase('last attempt pushes an aligned line', alignedLate)
	];
	expect(sends(cases)).toEqual([utc('12:00'), utc('11:45'), utc('12:05'), utc('12:10')]);
	recordExampleCases(
		{
			...recorded,
			state: 'snaps-a-window-aligned-first-line-to-the-next-window-boundary',
			file: 'snaps-a-window-aligned-first-line-to-the-next-window-boundary.json'
		},
		cases
	);
});

test('Holds a send to the end of quiet hours', () => {
	const cases = [
		batchCase('send at 22:05 is held to 08:00', { pending: lateDone }),
		batchCase('quiet hold off sends at 22:05', { pending: lateDone, quietHold: false }),
		batchCase('no quiet hours configured sends at 22:05', { pending: lateDone, quiet: null }),
		batchCase('undefined quiet hours send at 22:05', { pending: lateDone, quiet: undefined })
	];
	expect(sends(cases)).toEqual([utc('08:00', 23), utc('22:05'), utc('22:05'), utc('22:05')]);
	recordExampleCases(
		{
			...recorded,
			state: 'holds-a-send-to-the-end-of-quiet-hours',
			file: 'holds-a-send-to-the-end-of-quiet-hours.json'
		},
		cases
	);
});

test('Current behaviour: fails for a zero window or an unreadable quiet time', () => {
	const zero = intlCase('zero window snaps to NaN, quiet hold on', zeroWindow);
	const badStart = unitCase('unreadable quiet start, quiet hold on', { quiet: badQuiet });
	const nanOff = batchCase('zero window, quiet hold off, NaN', { ...zeroWindow, quietHold: false });
	const zeroDone = batchCase('zero window keeps the queued line time', { windowMs: 0 });
	const startOff = batchCase('bad quiet start ignored with quiet hold off', quietOff);
	expect(zero.error.name).toBe('RangeError');
	expect(badStart.error).toEqual({ name: 'RangeError', message: 'bad time "x", expected HH:MM' });
	expect(Number.isNaN(nanOff.output)).toBe(true);
	expect(sends([zeroDone, startOff])).toEqual([utc('11:50'), utc('12:05')]);
	recordExampleCases(
		{
			...recorded,
			state: 'current-behaviour-fails-for-a-zero-window-or-an-unreadable-quiet-time',
			file: 'current-behaviour-fails-for-a-zero-window-or-an-unreadable-quiet-time.json'
		},
		[zero, badStart, nanOff, zeroDone, startOff]
	);
});
