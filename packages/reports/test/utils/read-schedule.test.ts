import { expect, it } from 'vitest';
import { scheduleReadInput } from '../../src/lib/projects-sessions/hub-home/homeReadInputs';
import { readSchedule } from '../../src/lib/projects-sessions/hub-home/readSchedule';
import type {
	TrackerItemRecord,
	TrackerSources
} from '../../src/lib/projects-sessions/project-overview/projectOverviewTracker.types';

const now = Date.parse('2026-11-26T12:00:00.000Z');
const hour = 3_600_000;
const at = (hours: number) => new Date(now + hours * hour).toISOString();
const item = (id: string, hours: number | null, more: object = {}) =>
	({
		id,
		title: `Invented ${id}`,
		status: 'open',
		agent: 'harness',
		kind: 'task',
		due: hours === null ? null : at(hours),
		updated_at: at(-5),
		...more
	}) as unknown as TrackerItemRecord;
const items = [
	item('later', 30),
	item('soon', 2),
	item('missed', -3),
	item('undated', null),
	item('finished', -2, { status: 'done' }),
	item('note', 1, { kind: 'reminder' }),
	item('twin-b', 4),
	item('twin-a', 4)
];
const read = (range: object = {}, sources: unknown = { items, runs: [] }) =>
	readSchedule(
		{ sources: async () => sources as TrackerSources, now: () => now },
		{ offset: 0, limit: 100, ...range }
	);
const ids = async (range?: object) => {
	const answer = await read(range);
	return answer.status === 'ready' && answer.runs.map(({ id }) => id);
};

it('lists dated work earliest first, without reminders, finished or undated items', async () => {
	expect(await ids()).toEqual(['missed', 'soon', 'twin-a', 'twin-b', 'later']);
	expect(await read()).toMatchObject({ total: 5, offset: 0, claudeConnected: false });
});

it('includes the start of a range and leaves out its end', async () => {
	expect(await ids({ from: now + 2 * hour, to: now + 30 * hour })).toEqual([
		'soon',
		'twin-a',
		'twin-b'
	]);
	expect(await ids({ from: now + 30 * hour })).toEqual(['later']);
	expect(await ids({ to: now })).toEqual(['missed']);
});

it('pages through a range and still counts all of it', async () => {
	expect(await ids({ offset: 1, limit: 2 })).toEqual(['soon', 'twin-a']);
	expect(await read({ offset: 4, limit: 2 })).toMatchObject({ total: 5, offset: 4 });
	expect(await ids({ offset: 9 })).toEqual([]);
});

it('counts past the limits of the old list', async () => {
	const many = Array.from({ length: 450 }, (_, index) => item(`old${index}`, -1 - index));
	expect(await read({}, { items: many, runs: [] })).toMatchObject({ total: 450 });
});

it('is unavailable, not empty, when the Tracker could not be read', async () => {
	expect(await read({}, null)).toEqual({ status: 'unavailable' });
});

it('takes a range only when it runs forward and its page is in bounds', () => {
	const page = { version: 1, offset: 0, limit: 100 };
	const good = (more: object) => scheduleReadInput.safeParse({ ...page, ...more }).success;
	expect([{}, { from: 0 }, { to: 5 }, { from: 1, to: 2 }].map(good)).toEqual(Array(4).fill(true));
	const bad = [{ from: 2, to: 2 }, { from: 3, to: 2 }, { from: 1.5 }, { limit: 101 }, { day: 1 }];
	expect(bad.map(good)).toEqual(Array(5).fill(false));
});
