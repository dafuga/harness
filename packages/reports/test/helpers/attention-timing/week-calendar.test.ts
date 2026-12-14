import { describe, expect, it } from 'vitest';
import { weekCalendar, type WeekCalendarRunInput } from '../../../src/helpers/attention-timing/weekCalendar';

const TZ = 'Europe/Lisbon';

describe('weekCalendar', () => {
	it('computes Europe/Lisbon week layout, 09:00 height, status labels, agenda, and now line without mutation', () => {
		const refMs = Date.parse('2026-12-16T10:30:00.000Z'); // Wed 16 Dec 2026 10:30 WET (UTC+0)
		const runs: readonly WeekCalendarRunInput[] = Object.freeze([
			Object.freeze({ id: 'r1', title: 'Morning sync', source: 'tracker', dueState: 'due', dueAt: '2026-12-14T09:00:00.000Z' }),
			Object.freeze({ id: 'r2', title: 'Queue sweep', source: 'tracker', dueState: 'running', dueAt: '2026-12-15T11:00:00.000Z' }),
			Object.freeze({ id: 'r3', title: 'Claude digest', source: 'claude', dueState: 'scheduled', dueAt: '2026-12-16T08:00:00.000Z' }),
			Object.freeze({ id: 'r4', title: 'Future deploy', source: 'tracker', dueState: 'due', dueAt: Date.parse('2026-12-18T14:00:00.000Z'), selected: true })
		]);

		const res = weekCalendar(runs, refMs, TZ, 'week');

		expect(res.rangeLabel).toBe('14–20 Dec 2026');
		expect(res.days).toHaveLength(7);
		expect(res.days[0]).toEqual({ key: '2026-12-14', label: 'Mon', dateLabel: '14 Dec', isToday: false });
		expect(res.days[2]).toEqual({ key: '2026-12-16', label: 'Wed', dateLabel: '16 Dec', isToday: true });
		expect(res.now).toEqual({ dayIndex: 2, topPct: 43.75 });

		expect(res.blocks).toHaveLength(4);
		const monBlock = res.blocks.find((b) => b.id === 'r1')!;
		expect(monBlock).toMatchObject({
			dayIndex: 0,
			topPct: 37.5, // 9/24 = 37.5%
			heightPct: 3.125,
			lane: 0,
			lanes: 1,
			timeLabel: '09:00',
			source: 'tracker',
			sourceLabel: 'Tracker',
			statusLabel: 'Has not started',
			selected: false
		});
		expect(res.blocks.find((b) => b.id === 'r2')?.statusLabel).toBe('Running');
		expect(res.blocks.find((b) => b.id === 'r3')?.statusLabel).toBe('No result recorded');
		expect(res.blocks.find((b) => b.id === 'r3')?.sourceLabel).toBe('Claude');
		expect(res.blocks.find((b) => b.id === 'r4')).toMatchObject({
			dayIndex: 4,
			statusLabel: 'Upcoming',
			selected: true
		});
		expect(res.agenda.map((d) => d.dayLabel)).toEqual(['Mon 14 Dec', 'Tue 15 Dec', 'Wed 16 Dec', 'Fri 18 Dec']);
		expect(res.month.length % 7).toBe(0);
		expect(res.month.find((c) => c.key === '2026-12-14')?.items).toHaveLength(1);
	});

	it('handles Europe/Lisbon spring-forward and fall-back clock changes accurately', () => {
		// Spring forward: Sun 29 Mar 2026 (01:00 UTC -> 02:00 WEST)
		const springRef = Date.parse('2026-03-29T12:00:00.000Z');
		const spring = weekCalendar(
			[
				{ id: 'pre', title: 'Before spring DST', source: 'tracker', dueState: 'due', dueAt: '2026-03-29T00:30:00.000Z' },
				{ id: 'post', title: 'After spring DST', source: 'tracker', dueState: 'due', dueAt: '2026-03-29T01:30:00.000Z' },
				{ id: 'morning', title: 'Spring morning', source: 'claude', dueState: 'scheduled', dueAt: '2026-03-29T09:00:00.000Z' }
			],
			springRef,
			TZ,
			'week'
		);
		expect(spring.rangeLabel).toBe('23–29 Mar 2026');
		expect(spring.blocks.find((b) => b.id === 'pre')).toMatchObject({ dayIndex: 6, timeLabel: '00:30' });
		expect(spring.blocks.find((b) => b.id === 'post')).toMatchObject({ dayIndex: 6, timeLabel: '02:30' });
		expect(spring.blocks.find((b) => b.id === 'morning')).toMatchObject({ dayIndex: 6, timeLabel: '10:00', topPct: 41.6667 });

		// Fall back: Sun 25 Oct 2026 (01:00 UTC: 01:30 WEST -> 01:30 WET)
		const fallRef = Date.parse('2026-10-25T12:00:00.000Z');
		const fall = weekCalendar(
			[
				{ id: 'first-0130', title: 'First 01:30 (WEST)', source: 'tracker', dueState: 'due', dueAt: '2026-10-25T00:30:00.000Z' },
				{ id: 'second-0130', title: 'Second 01:30 (WET)', source: 'claude', dueState: 'scheduled', dueAt: '2026-10-25T01:30:00.000Z' },
				{ id: 'morning', title: 'Fall morning', source: 'tracker', dueState: 'due', dueAt: '2026-10-25T09:00:00.000Z' }
			],
			fallRef,
			TZ,
			'week'
		);
		expect(fall.rangeLabel).toBe('19–25 Oct 2026');
		const first = fall.blocks.find((b) => b.id === 'first-0130')!;
		const second = fall.blocks.find((b) => b.id === 'second-0130')!;
		expect(first.timeLabel).toBe('01:30');
		expect(second.timeLabel).toBe('01:30');
		expect(first.lanes).toBe(2);
		expect(second.lanes).toBe(2);
		expect(new Set([first.lane, second.lane])).toEqual(new Set([0, 1]));
		expect(fall.blocks.find((b) => b.id === 'morning')).toMatchObject({ dayIndex: 6, timeLabel: '09:00', topPct: 37.5 });
	});

	it('clamps a run at 23:50 so topPct + heightPct never exceeds 100', () => {
		const refMs = Date.parse('2026-12-14T12:00:00.000Z');
		const res = weekCalendar(
			[{ id: 'late', title: 'Late night job', source: 'tracker', dueState: 'due', dueAt: '2026-12-14T23:50:00.000Z' }],
			refMs,
			TZ,
			'week'
		);
		expect(res.blocks).toHaveLength(1);
		const late = res.blocks[0];
		expect(late.timeLabel).toBe('23:50');
		expect(late.topPct).toBeCloseTo((1430 / 1440) * 100, 3);
		expect(late.heightPct).toBeCloseTo((10 / 1440) * 100, 3);
		expect(late.topPct + late.heightPct).toBeLessThanOrEqual(100);
	});

	it('assigns concurrent lanes when several runs share the same minute', () => {
		const refMs = Date.parse('2026-12-14T08:00:00.000Z');
		const res = weekCalendar(
			[
				{ id: 'c', title: 'Third', source: 'claude', dueAt: '2026-12-14T09:00:00.000Z' },
				{ id: 'a', title: 'First', source: 'tracker', dueAt: '2026-12-14T09:00:00.000Z' },
				{ id: 'b', title: 'Second', source: 'tracker', dueAt: '2026-12-14T09:00:00.000Z' },
				{ id: 'solo', title: 'Afternoon solo', source: 'tracker', dueAt: '2026-12-14T15:00:00.000Z' }
			],
			refMs,
			TZ,
			'week'
		);
		const concurrent = res.blocks.filter((b) => b.id !== 'solo');
		expect(concurrent.map((b) => ({ id: b.id, lane: b.lane, lanes: b.lanes }))).toEqual([
			{ id: 'a', lane: 0, lanes: 3 },
			{ id: 'b', lane: 1, lanes: 3 },
			{ id: 'c', lane: 2, lanes: 3 }
		]);
		expect(res.blocks.find((b) => b.id === 'solo')).toMatchObject({ lane: 0, lanes: 1 });
	});

	it('handles a week crossing the turn of the year cleanly', () => {
		const refMs = Date.parse('2026-12-31T12:00:00.000Z');
		const res = weekCalendar(
			[
				{ id: 'nye', title: 'Year-end close', source: 'tracker', dueState: 'due', dueAt: '2026-12-31T18:00:00.000Z' },
				{ id: 'nyd', title: 'New-year kickoff', source: 'claude', dueState: 'scheduled', dueAt: '2027-01-01T09:00:00.000Z' }
			],
			refMs,
			TZ,
			'week'
		);
		expect(res.rangeLabel).toBe('28 Dec 2026–3 Jan 2027');
		expect(res.days[0].key).toBe('2026-12-28');
		expect(res.days[6].key).toBe('2027-01-03');
		expect(res.blocks.find((b) => b.id === 'nye')?.dayIndex).toBe(3);
		expect(res.blocks.find((b) => b.id === 'nyd')?.dayIndex).toBe(4);
	});

	it('handles an empty week, month view, and runs without a valid date', () => {
		const refMs = Date.parse('2026-12-14T12:00:00.000Z');
		const empty = weekCalendar([], refMs, TZ, 'week', { nowMs: Date.parse('2026-12-28T12:00:00.000Z') });
		expect(empty.days).toHaveLength(7);
		expect(empty.blocks).toEqual([]);
		expect(empty.agenda).toEqual([]);
		expect(empty.now).toBeNull();

		const withBadDates = weekCalendar(
			[
				{ id: 'no-date-1', title: 'Missing null', source: 'tracker', dueAt: null },
				{ id: 'no-date-2', title: 'Missing undef', source: 'claude' },
				{ id: 'bad-date', title: 'Unparseable', source: 'tracker', dueAt: 'not-a-date' },
				{ id: 'good', title: 'Valid run', source: 'tracker', dueState: 'queued', dueAt: '2026-12-14T10:00:00.000Z' }
			],
			refMs,
			TZ,
			'month',
			{ selectedId: 'good' }
		);
		expect(withBadDates.rangeLabel).toBe('December 2026');
		expect(withBadDates.blocks).toHaveLength(1);
		expect(withBadDates.blocks[0]).toMatchObject({ id: 'good', statusLabel: 'Queued', selected: true });
		expect(withBadDates.month.filter((c) => c.inMonth)).toHaveLength(31);
	});
});
