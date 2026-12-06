// @harness-uid u_jkomno4o5u
import type { TrackerHubJournalEntry, TrackerHubOptions } from '../TrackerHubSyncService.types';
import type { TrackerHubPolls } from './TrackerHubPolls';
import { trackerHubResponse } from './hubHttp';
import { TrackerHubInputError } from './TrackerHubInputError';

export async function readJournalPage(
	options: TrackerHubOptions,
	polls: TrackerHubPolls,
	{ query, signal, peer }: { query: URLSearchParams; signal?: AbortSignal; peer: string }
): Promise<Response> {
	const { store, duePolicy } = options;
	const scope = peer === 'dcnuc3' ? options.allowNucItem : undefined;
	if (peer === 'dcnuc3' && !scope)
		return trackerHubResponse(403, { error: 'journal scope unavailable' });
	const since = nonnegativeInteger(query, 'since', 0);
	const limit = Math.min(nonnegativeInteger(query, 'limit', 1000), 5000);
	const wait = Math.min(nonnegativeNumber(query, 'wait', 0), 60) * 1000;
	const ops = await pollJournal(store, polls, { since, limit, wait, signal });
	const max = store.maxSeq();
	return trackerHubResponse(200, {
		ops: scope ? filterJournal(ops, scope) : ops,
		...(scope && { journal_scope: 'harness' as const }),
		last: ops.at(-1)?.seq ?? Math.min(since, max),
		max,
		db_id: store.dbId,
		hub: store.node,
		due_policy: duePolicy?.()
	});
}

async function pollJournal(
	store: TrackerHubOptions['store'],
	polls: TrackerHubPolls,
	{
		since,
		limit,
		wait,
		signal
	}: { since: number; limit: number; wait: number; signal?: AbortSignal }
) {
	let ops = store.opsSince(since, limit);
	if (ops.length === 0 && wait > 0 && store.maxSeq() >= since) {
		await polls.wait(wait, signal);
		signal?.throwIfAborted();
		ops = store.opsSince(since, limit);
	}
	return ops;
}

function filterJournal(
	ops: readonly TrackerHubJournalEntry[],
	allow: NonNullable<TrackerHubOptions['allowNucItem']>
) {
	const allowed = new Map<string, boolean>();
	return ops.filter(({ item_id }) => {
		if (!allowed.has(item_id)) allowed.set(item_id, allow(item_id));
		return allowed.get(item_id);
	});
}

function nonnegativeNumber(query: URLSearchParams, key: string, fallback: number): number {
	const parameter = query.get(key);
	const value = parameter === null || parameter === '' ? fallback : Number(parameter);
	if (!Number.isFinite(value) || value < 0) throw new TrackerHubInputError(400, `invalid ${key}`);
	return value;
}

function nonnegativeInteger(query: URLSearchParams, key: string, fallback: number): number {
	const value = nonnegativeNumber(query, key, fallback);
	if (!Number.isSafeInteger(value)) throw new TrackerHubInputError(400, `invalid ${key}`);
	return value;
}
