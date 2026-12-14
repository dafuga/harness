// @harness-uid u_aapphcoopf
import type {
	WeekCalendarAgendaDay, WeekCalendarAgendaItem, WeekCalendarBlock, WeekCalendarDay,
	WeekCalendarMonthCell, WeekCalendarNow, WeekCalendarOptions, WeekCalendarResult,
	WeekCalendarRunInput, WeekCalendarView
} from './weekCalendar.types';
export type {
	WeekCalendarAgendaDay, WeekCalendarAgendaItem, WeekCalendarBlock, WeekCalendarDay,
	WeekCalendarMonthCell, WeekCalendarNow, WeekCalendarOptions, WeekCalendarResult,
	WeekCalendarRunInput, WeekCalendarView
} from './weekCalendar.types';

const MINUTES_PER_DAY = 1440;
const BLOCK_DURATION_MIN = 45;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

interface ZonedParts { year: number; month: number; day: number; hour: number; minute: number }
interface RawBlock extends Omit<WeekCalendarBlock, 'lane' | 'lanes'> { startMin: number; endMin: number }

const pad2 = (n: number): string => String(n).padStart(2, '0');
const dateKey = (y: number, m: number, d: number): string => `${y}-${pad2(m)}-${pad2(d)}`;
const roundPct = (v: number): number => Math.round(v * 10000) / 10000;

function zonedParts(ms: number, timeZone: string): ZonedParts {
	const fmt = new Intl.DateTimeFormat('en-GB', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	});
	const map: Record<string, number> = {};
	for (const p of fmt.formatToParts(new Date(ms))) {
		if (p.type !== 'literal') map[p.type] = Number(p.value);
	}
	return { year: map.year, month: map.month, day: map.day, hour: map.hour % 24, minute: map.minute };
}

function parseDueMs(dueAt: string | number | null | undefined): number | null {
	if (typeof dueAt === 'number') return Number.isFinite(dueAt) ? dueAt : null;
	if (typeof dueAt === 'string' && dueAt.trim()) {
		const ms = Date.parse(dueAt);
		return Number.isFinite(ms) ? ms : null;
	}
	return null;
}

function addCivilDays(y: number, m: number, d: number, delta: number): { year: number; month: number; day: number; dow: number } {
	const dt = new Date(Date.UTC(y, m - 1, d + delta));
	const dow = (dt.getUTCDay() + 6) % 7;
	return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate(), dow };
}

function formatSourceLabel(source: string): string {
	const clean = source.trim().toLowerCase();
	if (clean === 'tracker') return 'Tracker';
	if (clean === 'claude') return 'Claude';
	return clean ? clean[0].toUpperCase() + clean.slice(1) : 'Unknown';
}

function formatStatusLabel(dueMs: number, nowMs: number, source: string, dueState?: string | null): string {
	if (dueMs > nowMs) return 'Upcoming';
	const st = (dueState ?? '').trim().toLowerCase();
	if (st === 'running') return 'Running';
	if (st === 'queued') return 'Queued';
	if (source.trim().toLowerCase() === 'claude') return 'No result recorded';
	return 'Has not started';
}

function formatRangeLabel(days: readonly { year: number; month: number; day: number }[], ref: ZonedParts, view: WeekCalendarView): string {
	if (view === 'month') return `${MONTHS_LONG[ref.month - 1]} ${ref.year}`;
	const first = days[0];
	const last = days[days.length - 1];
	if (first.year !== last.year) {
		return `${first.day} ${MONTHS_SHORT[first.month - 1]} ${first.year}–${last.day} ${MONTHS_SHORT[last.month - 1]} ${last.year}`;
	}
	if (first.month !== last.month) {
		return `${first.day} ${MONTHS_SHORT[first.month - 1]}–${last.day} ${MONTHS_SHORT[last.month - 1]} ${last.year}`;
	}
	return `${first.day}–${last.day} ${MONTHS_SHORT[last.month - 1]} ${last.year}`;
}

function assignLanes(dayBlocks: RawBlock[]): WeekCalendarBlock[] {
	const sorted = [...dayBlocks].sort((a, b) => a.startMin - b.startMin || a.id.localeCompare(b.id));
	const out: WeekCalendarBlock[] = [];
	let cluster: { block: RawBlock; lane: number }[] = [];
	let laneEnds: number[] = [];
	const flush = () => {
		const total = Math.max(1, laneEnds.length);
		for (const item of cluster) {
			const b = item.block;
			out.push({
				id: b.id, dayIndex: b.dayIndex, topPct: b.topPct, heightPct: b.heightPct,
				lane: item.lane, lanes: total, title: b.title, timeLabel: b.timeLabel,
				source: b.source, sourceLabel: b.sourceLabel, statusLabel: b.statusLabel, selected: b.selected
			});
		}
		cluster = [];
		laneEnds = [];
	};
	for (const b of sorted) {
		if (cluster.length > 0 && laneEnds.every((end) => end <= b.startMin)) flush();
		let lane = laneEnds.findIndex((end) => end <= b.startMin);
		if (lane === -1) {
			lane = laneEnds.length;
			laneEnds.push(b.endMin);
		} else {
			laneEnds[lane] = b.endMin;
		}
		cluster.push({ block: b, lane });
	}
	if (cluster.length > 0) flush();
	return out;
}

function buildMonthGrid(
	ref: ZonedParts,
	todayKey: string,
	itemsByDay: ReadonlyMap<string, WeekCalendarAgendaItem[]>
): WeekCalendarMonthCell[] {
	const firstOfMonth = addCivilDays(ref.year, ref.month, 1, 0);
	const daysInMonth = new Date(Date.UTC(ref.year, ref.month, 0)).getUTCDate();
	const totalCells = Math.ceil((firstOfMonth.dow + daysInMonth) / 7) * 7;
	const cells: WeekCalendarMonthCell[] = [];
	for (let i = 0; i < totalCells; i++) {
		const c = addCivilDays(ref.year, ref.month, 1, i - firstOfMonth.dow);
		const key = dateKey(c.year, c.month, c.day);
		cells.push({
			key,
			dayNumber: c.day,
			inMonth: c.year === ref.year && c.month === ref.month,
			isToday: key === todayKey,
			items: itemsByDay.get(key) ?? []
		});
	}
	return cells;
}

/**
 * @pure Computes deterministic week/month calendar layout in the given IANA timeZone without clock or I/O.
 */
export function weekCalendar(
	runs: readonly WeekCalendarRunInput[],
	referenceDateMs: number,
	timeZone: string,
	view: WeekCalendarView,
	options?: WeekCalendarOptions
): WeekCalendarResult {
	const nowMs = options?.nowMs ?? referenceDateMs;
	const ref = zonedParts(referenceDateMs, timeZone);
	const nowParts = zonedParts(nowMs, timeZone);
	const todayKey = dateKey(nowParts.year, nowParts.month, nowParts.day);
	const refCivil = addCivilDays(ref.year, ref.month, ref.day, 0);
	const weekCivils = Array.from({ length: 7 }, (_, i) => addCivilDays(ref.year, ref.month, ref.day, i - refCivil.dow));
	const dayIndexByKey = new Map<string, number>();
	const days: WeekCalendarDay[] = weekCivils.map((c, idx) => {
		const key = dateKey(c.year, c.month, c.day);
		dayIndexByKey.set(key, idx);
		return { key, label: WEEKDAYS[idx], dateLabel: `${c.day} ${MONTHS_SHORT[c.month - 1]}`, isToday: key === todayKey };
	});
	const nowDayIdx = dayIndexByKey.get(todayKey);
	const now: WeekCalendarNow | null =
		nowDayIdx !== undefined ? { dayIndex: nowDayIdx, topPct: roundPct(((nowParts.hour * 60 + nowParts.minute) / MINUTES_PER_DAY) * 100) } : null;
	const dayRawBlocks: RawBlock[][] = Array.from({ length: 7 }, () => []);
	const itemsByDay = new Map<string, { sortMin: number; item: WeekCalendarAgendaItem }[]>();
	for (const run of runs) {
		const dueMs = parseDueMs(run.dueAt);
		if (dueMs === null) continue;
		const p = zonedParts(dueMs, timeZone);
		const key = dateKey(p.year, p.month, p.day);
		const startMin = p.hour * 60 + p.minute;
		const timeLabel = `${pad2(p.hour)}:${pad2(p.minute)}`;
		const sourceLabel = formatSourceLabel(run.source);
		const statusLabel = formatStatusLabel(dueMs, nowMs, run.source, run.dueState);
		const selected = options?.selectedId != null ? run.id === options.selectedId : Boolean(run.selected);
		const item: WeekCalendarAgendaItem = { id: run.id, title: run.title, timeLabel, source: run.source, sourceLabel, statusLabel, selected };
		const list = itemsByDay.get(key) ?? [];
		list.push({ sortMin: startMin, item });
		itemsByDay.set(key, list);
		const dIdx = dayIndexByKey.get(key);
		if (dIdx !== undefined) {
			const topPct = roundPct((startMin / MINUTES_PER_DAY) * 100);
			const endMin = Math.min(MINUTES_PER_DAY, startMin + BLOCK_DURATION_MIN);
			const heightPct = roundPct(((endMin - startMin) / MINUTES_PER_DAY) * 100);
			dayRawBlocks[dIdx].push({ id: run.id, dayIndex: dIdx, startMin, endMin, topPct, heightPct, title: run.title, timeLabel, source: run.source, sourceLabel, statusLabel, selected });
		}
	}
	const sortedItemsByDay = new Map<string, WeekCalendarAgendaItem[]>();
	for (const [k, list] of itemsByDay) {
		sortedItemsByDay.set(k, list.sort((a, b) => a.sortMin - b.sortMin || a.item.id.localeCompare(b.item.id)).map((x) => x.item));
	}
	const blocks = dayRawBlocks.flatMap(assignLanes);
	const agenda: WeekCalendarAgendaDay[] = days
		.map((d) => ({ dayKey: d.key, dayLabel: `${d.label} ${d.dateLabel}`, isToday: d.isToday, items: sortedItemsByDay.get(d.key) ?? [] }))
		.filter((d) => d.items.length > 0);
	return {
		rangeLabel: formatRangeLabel(weekCivils, ref, view),
		days,
		blocks,
		now,
		agenda,
		month: buildMonthGrid(ref, todayKey, sortedItemsByDay)
	};
}
