// @harness-uid u_bh6krp4zmq
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { homeSnapshotCache } from '$reports/utils/projects-sessions/homeSnapshotCache';
import type { HostedBrowser } from '../../utils/development-tooling/browserContext';
import { liveReadMs } from '../../lib/networking-security/hubLiveUpdates';
import { watchWhileVisible } from '../../routes/tracker-overview/overviewClient';
import { homeSnapshot, selectSnapshot } from './hubHomeClient';
import { hubHomeReads } from './hubHomeReads';
import type { Reading, Readings } from './hubHomeSource.types';

function liveSnapshot(state: Readings) {
	const linked = state.live;
	if (!linked || linked.unlisted || (linked.linked > 0 && !linked.snapshot)) return null;
	const snapshot = linked.snapshot ?? homeSnapshot(state.home);
	return snapshot?.overview.status === 'ready' && !snapshot.incomplete ? snapshot : null;
}

const cacheKey = (account: string, page?: string) =>
	page ? 'page:' + JSON.stringify([account, page]) : account;
function saveReading(state: Readings, snapshot: OwnerHomeSnapshot) {
	const account = state.account;
	if (!account) return;
	const record = {
		account: cacheKey(account, state.page),
		at: Date.now(),
		snapshot,
		controlled: state.home?.controlled ?? []
	};
	homeSnapshotCache.save(record);
	state.cached = record;
}

export async function refresh(state: Readings, reading: Reading, computersOnly = false) {
	const reads = reading.reads;
	if (!reads) return;
	const turn = ++reading.readTurn;
	// Invalidate writes immediately. Only defer the visual indicator for fresh data.
	state.updating = state.fresh ? 'background' : true;
	state.fresh = false;
	const current = () => reading.reads === reads && reading.readTurn === turn;
	const timer =
		state.updating === 'background'
			? setTimeout(() => {
					if (current()) state.updating = true;
				}, 750)
			: undefined;
	try {
		await (computersOnly ? reads.computers() : reads.read());
	} finally {
		clearTimeout(timer);
		if (current()) state.updating = false;
	}
	if (!current()) return;
	const snapshot = liveSnapshot(state);
	if (snapshot) saveReading(state, snapshot);
	else saveRefreshFallback(state);
	state.fresh = Boolean(snapshot);
}

function saveRefreshFallback(state: Readings) {
	if (!state.cached && !state.fallback)
		state.fallback = state.live?.snapshot ?? homeSnapshot(state.home);
}

export function refreshAll(state: Readings, reading: Reading) {
	if (!reading.reads) return;
	state.now = reading.readAllAt = Date.now();
	void refresh(state, reading);
	for (const listener of reading.listeners) listener();
}

export function receiveHome(
	state: Readings,
	account: string,
	page: string | undefined,
	result: NonNullable<Readings['home']>
) {
	if (state.account !== account || state.page !== page) return;
	const key = cacheKey(account, page);
	if (page) {
		state.live = null;
		if (result.transient) {
			keepCurrentProjection(state, key, account);
			return;
		}
		state.fallback = null;
		state.cached = null;
		if (result.granted && result.actorId === account && !result.snapshot) {
			const cached = homeSnapshotCache.read(key);
			const fields = (result as { fields?: string[] }).fields;
			if (cached && fields?.length)
				state.cached = {
					...cached,
					controlled: fields.includes('agents') ? cached.controlled : [],
					snapshot: selectSnapshot(cached.snapshot, fields)
				};
		}
	}
	state.home = result;
	state.now = Date.now();
	if (!result.granted && !result.transient) {
		homeSnapshotCache.clear(key);
		state.cached = null;
		state.fallback = null;
	}
	if (!state.cached && !state.fallback) state.fallback = homeSnapshot(result);
}

/** Reads for one signed-in account until the returned stop is called. */
export function readFor(
	browser: HostedBrowser,
	state: Readings,
	reading: Reading,
	account: string,
	page?: string
) {
	const { api, session } = browser;
	state.account = account;
	state.page = page;
	const key = cacheKey(account, page);
	state.cached = page ? null : homeSnapshotCache.read(key);
	const reads = hubHomeReads({
		page,
		api,
		refresh: () => void refresh(state, reading),
		actor: () => (session.actor?.id === account ? account : undefined),
		home: (result) => receiveHome(state, account, page, result),
		linked: (result) => {
			state.live = result;
			state.now = Date.now();
		}
	});
	reading.reads = reads;
	refreshAll(state, reading);
	const stop = watchWhileVisible(() => {
		const pushed = state.link === 'live' && Date.now() - reading.readAllAt < liveReadMs;
		const actor = session.actor?.id;
		void session.check().then(() => {
			// Change notices cover the stored Home only: linked computers are asked every turn.
			if (!actor || session.actor?.id !== actor) return;
			if (pushed) void refresh(state, reading, true);
			else refreshAll(state, reading);
		});
	});
	return () => {
		reads.close();
		stop();
		reading.reads = null;
		state.home = state.live = state.cached = state.fallback = null;
		state.account = null;
		state.page = undefined;
		state.fresh = false;
		state.updating = false;
	};
}

function keepCurrentProjection(state: Readings, key: string, account: string) {
	// Only reuse this session's current page. A cold start needs a fresh grant.
	if (!state.cached && state.fallback && state.home?.granted && state.home.actorId === account)
		state.cached = {
			account: key,
			at: state.now,
			snapshot: state.fallback,
			controlled: state.home.controlled ?? []
		};
	state.home = { granted: false, transient: true, snapshot: null };
	state.fallback = null;
	state.fresh = false;
}
