// @harness-uid u_g7kdpz7bel
import { readTrackerUnreadInfo } from '../../../repositories/projects-sessions/tracker-item-read-repository/trackerForYou';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import type { TrackerItemInput } from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import type { TrackerLocalApiDependencies } from '../TrackerLocalApiService.types';
import { isTrackerDaniel, readActor } from './trackerLocalActor';
import { readItemBody } from './trackerLocalItemMutation';
import { trackerResponse } from './trackerLocalResponse';

export async function writeTrackerForYou(
	request: Request,
	[, id, verb]: string[],
	ports: TrackerLocalApiDependencies
): Promise<Response | undefined> {
	const { store, items } = ports;
	if (request.method !== 'POST' || !id || (verb !== 'inform' && verb !== 'read')) return undefined;
	const body = await readItemBody(request);
	request.signal.throwIfAborted();
	const actor = readActor(request.headers);
	if (verb === 'read' && !isTrackerDaniel(actor))
		throw trackerItemError('only Daniel can mark information as read', 403);
	const itemId = store.commitLocal(() => {
		const itemId = items.resolve(id).id;
		const operation =
			verb === 'inform'
				? { itemId, actor, fields: informFields(body) }
				: acknowledge(store, itemId, body, actor);
		return { result: itemId, operation };
	});
	return trackerResponse(200, items.getStored(itemId));
}

function informFields(body: TrackerItemInput) {
	const text = typeof body.text === 'string' ? body.text.trim() : '';
	if (!text || text.length > 4000)
		throw trackerItemError('information must be between 1 and 4,000 characters');
	return { 'inform+': text };
}

function acknowledge(
	store: TrackerLocalApiDependencies['store'],
	itemId: string,
	body: TrackerItemInput,
	actor: string | null
) {
	const ids = body.ids;
	if (ids !== undefined && (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')))
		throw trackerItemError('invalid message identifiers');
	const unread = readTrackerUnreadInfo(store.database, itemId).get(itemId) ?? [];
	const selected = ids === undefined ? undefined : new Set(ids as string[]);
	const acknowledged = unread.map(({ id }) => id).filter((id) => !selected || selected.has(id));
	return acknowledged.length ? { itemId, actor, fields: { 'read+': acknowledged } } : undefined;
}
