import type { QuietWindow, WallClockParts } from './timerInternals.types';

export const defaultTrackerTimeZone = 'Europe/Lisbon';

const formatterCache = new Map<string, Intl.DateTimeFormat>();

export function dateFormatterFor(timeZone: string): Intl.DateTimeFormat {
	let formatter = formatterCache.get(timeZone);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat('en-GB', {
			timeZone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			hourCycle: 'h23'
		});
		formatterCache.set(timeZone, formatter);
	}
	return formatter;
}

export function zonedWallClock(atMs: number, timeZone: string): WallClockParts {
	const parts = dateFormatterFor(timeZone).formatToParts(new Date(atMs));
	const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
	return {
		year: pick('year'),
		month: pick('month'),
		day: pick('day'),
		hour: pick('hour') % 24,
		minute: pick('minute'),
		second: pick('second')
	};
}

export function wallClockToEpochMs(
	wall: { year: number; month: number; day: number; hour: number; minute: number },
	timeZone: string
): number {
	const guess = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
	const first = guess - zoneOffsetMs(guess, timeZone);
	const second = zoneOffsetMs(first, timeZone);
	return guess - second === first ? first : guess - second;
}

function zoneOffsetMs(atMs: number, timeZone: string): number {
	const z = zonedWallClock(atMs, timeZone);
	return (
		Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute, z.second) -
		Math.floor(atMs / 1000) * 1000
	);
}

function clockMinutes(hhmm: string): number {
	const [hour, minute] = hhmm.split(':').map(Number);
	return hour * 60 + minute;
}

function isQuietMinute(current: number, start: number, end: number): boolean {
	if (start === end) return false;
	return start < end ? current >= start && current < end : current >= start || current < end;
}

/** Earliest instant at or after atMs outside the quiet window. */
export function quietHourBoundary(atMs: number, quiet: QuietWindow | null | undefined): number {
	if (!quiet || !quiet.enabled) return atMs;
	const tz = quiet.tz || defaultTrackerTimeZone;
	const start = clockMinutes(quiet.start);
	const end = clockMinutes(quiet.end);
	const now = zonedWallClock(atMs, tz);
	const current = now.hour * 60 + now.minute;
	if (!isQuietMinute(current, start, end)) return atMs;
	const dayOffset = current >= end ? 1 : 0;
	return wallClockToEpochMs(
		{
			year: now.year,
			month: now.month,
			day: now.day + dayOffset,
			hour: Math.floor(end / 60),
			minute: end % 60
		},
		tz
	);
}

export function trackerIsoTime(atMs: number): string {
	return new Date(atMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function formatHubHlc(atMs: number, counter: number, node: string): string {
	const ms = String(Math.max(0, Math.floor(atMs))).padStart(15, '0');
	const count = String(Math.max(0, Math.floor(counter))).padStart(6, '0');
	return `${ms}-${count}-${node}`;
}
