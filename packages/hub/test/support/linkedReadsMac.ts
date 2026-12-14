import type { Row } from './linkedReadsMac.types';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
import { trackerHiddenItems } from '../../../../src/utils/projects-sessions/trackerHiddenItems';
import type { TrackerHiddenRow } from '../../../../src/utils/projects-sessions/trackerHiddenItems.types';
import { recordedTracker, recordedTrackerFetch } from './recordedTracker';

export const now = Date.parse('2026-11-26T12:00:00.000Z');
export const recent = new Date(now - 60_000).toISOString();
export const tomorrow = new Date(now + 86_400_000).toISOString();

export const task = (id: string, change: Row = {}): Row => ({
	id,
	title: `Invented ${id}`,
	status: 'open',
	kind: 'task',
	agent: 'harness',
	updated_at: recent,
	sensitive: false,
	deleted: false,
	...change
});
export const question = {
	status: 'blocked',
	needs_daniel: true,
	resolved: false,
	question: 'Invented question?',
	options: [
		{ label: 'Yes', effect: 'Go on', recommended: true },
		{ label: 'No', effect: 'Stop' }
	]
};

/** The Mac's own handlers over a recorded Tracker, with JSON between as on the wire. */
export function mac(extra: Row[] = [], recorded = false) {
	const tracker = recordedTracker();
	const items = [...(recorded ? tracker.items : []), ...extra];
	const answers = recordedTrackerFetch({ ...tracker, items } as typeof tracker);
	/** The filters of the Tracker's own list and item addresses, as far as these reads use them. */
	const listed = (search: URLSearchParams) =>
		(items as Row[]).filter(
			(item) =>
				// Like the real Tracker, which lists no deleted item.
				!item.deleted &&
				(!search.has('flagged') || (item.needs_daniel && !item.resolved)) &&
				['kind', 'agent', 'parent'].every(
					(key) => !search.has(key) || item[key] === search.get(key)
				)
		);
	const asked: string[] = [];
	const fetcher = (async (target: string | URL | Request) => {
		const { pathname, search, searchParams } = new URL(String(target));
		asked.push(pathname + search);
		if (['/home-items', '/reminder-items'].includes(pathname))
			return Response.json(listed(searchParams).map((item) => ({ ...item, notes_log: undefined })));
		if (pathname === '/home-details') {
			const ids = searchParams.get('ids')?.split(',') ?? [];
			return Response.json({
				items: ids.map((id) => items.find((item) => item.id === id)),
				hidden: trackerHiddenItems(items as unknown as TrackerHiddenRow[])
			});
		}
		if (pathname === '/items') return Response.json(listed(searchParams));
		if (pathname === '/hidden-items')
			return Response.json(trackerHiddenItems(items as unknown as TrackerHiddenRow[]));
		if (pathname.startsWith('/items/')) {
			const item = (items as Row[]).find(({ id }) => pathname === `/items/${id}`);
			return item ? Response.json(item) : Response.json({ error: 'no item' }, { status: 404 });
		}
		if (pathname === '/autolaunch/preference') return new Response(null, { status: 404 });
		return answers(target);
	}) as typeof fetch;
	const reads = createHomeReads(fetcher);
	const ask = async (method: keyof typeof reads, fields: Row = {}) =>
		JSON.parse(JSON.stringify(await reads[method]({ version: 1, ...fields })));
	return { ask, asked, fetcher };
}

export const detail = { itemId: 'seen' };
export const fieldsOf = (method: string) => (method === 'homeTaskDetail' ? detail : {});
