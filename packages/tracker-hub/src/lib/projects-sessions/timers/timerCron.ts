import type { CronField, CronSchedule } from './timerInternals.types';
import { dateFormatterFor, zonedWallClock } from './timerTime';

const dayMs = 86_400_000;
const macros: Readonly<Record<string, string>> = {
	'@hourly': '0 * * * *',
	'@daily': '0 0 * * *',
	'@midnight': '0 0 * * *',
	'@weekly': '0 0 * * 0',
	'@monthly': '0 0 1 * *',
	'@yearly': '0 0 1 1 *',
	'@annually': '0 0 1 1 *'
};
const fields: readonly CronField[] = [
	{ name: 'minute', min: 0, max: 59 },
	{ name: 'hour', min: 0, max: 23 },
	{ name: 'day-of-month', min: 1, max: 31 },
	{
		name: 'month',
		min: 1,
		max: 12,
		names: 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
	},
	{ name: 'day-of-week', min: 0, max: 7, names: 'sun mon tue wed thu fri sat'.split(' ') }
];

/** Pure Worker-safe cron occurrence walker in the supplied IANA timezone. */
export function nextCronOccurrence(raw: string, timeZone: string): (after: number) => number {
	const schedule = parseSchedule(raw.trim());
	dateFormatterFor(timeZone);
	const times = [...schedule.hours]
		.flatMap((hour) => [...schedule.minutes].map((minute) => (hour * 60 + minute) * 60_000))
		.sort((left, right) => left - right);
	return (after) => findNextOccurrence(schedule, times, timeZone, after);
}

function findNextOccurrence(
	schedule: CronSchedule,
	times: readonly number[],
	timeZone: string,
	after: number
): number {
	const date = zonedWallClock(after, timeZone);
	const start = Date.UTC(date.year, date.month - 1, date.day) - dayMs;
	for (let index = 0; index < 366 * 5 + 2; index++) {
		const day = start + index * dayMs;
		if (!matchesDay(schedule, new Date(day))) continue;
		const next = nextWallTime(day, after, times, timeZone);
		if (next !== undefined) return next;
	}
	throw new Error('cron schedule never fires within five years');
}

function parseSchedule(raw: string): CronSchedule {
	const macro = raw.toLowerCase();
	const parts = (Object.hasOwn(macros, macro) ? macros[macro] : raw).split(/\s+/);
	if (parts.length !== 5) {
		throw new Error(`cron needs 5 fields, got "${raw}"`);
	}
	const [minutes, hours, daysOfMonth, months, daysOfWeek] = parts.map((part, index) =>
		parseField(part, fields[index])
	);
	if (daysOfWeek.delete(7)) daysOfWeek.add(0);
	return {
		minutes,
		hours,
		daysOfMonth,
		months,
		daysOfWeek,
		anyDayOfMonth: parts[2] === '*',
		anyDayOfWeek: parts[4] === '*'
	};
}

function parseField(text: string, field: CronField): Set<number> {
	const values = new Set<number>();
	for (const part of text.split(',')) {
		const [range, stepText] = part.split('/');
		const step = stepText === undefined ? 1 : Number(stepText);
		if (!Number.isInteger(step) || step < 1) {
			throw new Error(`bad step in ${field.name} "${part}"`);
		}
		const [lo, hi] = cronRange(range, stepText !== undefined, field);
		for (let value = lo; value <= hi; value += step) values.add(value);
	}
	return values;
}

function cronRange(range: string, stepped: boolean, field: CronField): [number, number] {
	if (range === '*') return [field.min, field.max];
	if (range.includes('-')) {
		const [left, right] = range.split('-');
		const lo = cronValue(left, field);
		const hi = cronValue(right, field);
		if (lo > hi) throw new Error(`bad range in ${field.name} "${range}"`);
		return [lo, hi];
	}
	const lo = cronValue(range, field);
	return [lo, stepped ? field.max : lo];
}

function cronValue(text: string, field: CronField): number {
	const index = field.names?.indexOf(text.toLowerCase()) ?? -1;
	if (index >= 0) return index + field.min;
	if (!/^\d+$/.test(text)) throw new Error(`bad ${field.name} value "${text}"`);
	const value = Number(text);
	if (value < field.min || value > field.max) {
		throw new Error(`${field.name} ${value} out of range ${field.min}-${field.max}`);
	}
	return value;
}

function matchesDay(schedule: CronSchedule, date: Date): boolean {
	if (!schedule.months.has(date.getUTCMonth() + 1)) return false;
	const dayOfMonth = schedule.daysOfMonth.has(date.getUTCDate());
	const dayOfWeek = schedule.daysOfWeek.has(date.getUTCDay());
	if (schedule.anyDayOfMonth) return schedule.anyDayOfWeek || dayOfWeek;
	if (schedule.anyDayOfWeek) return dayOfMonth;
	return dayOfMonth || dayOfWeek;
}

function nextWallTime(
	day: number,
	after: number,
	times: readonly number[],
	timeZone: string
): number | undefined {
	for (const time of times) {
		const guess = day + time;
		const initial = guess - offsetAt(guess, timeZone);
		const epoch = guess - offsetAt(initial, timeZone);
		if (epoch > after) return epoch;
	}
	return undefined;
}

function offsetAt(epoch: number, timeZone: string): number {
	const { year, month, day, hour, minute, second } = zonedWallClock(epoch, timeZone);
	return Date.UTC(year, month - 1, day, hour, minute, second) - epoch;
}
