// @harness-uid u_bh6krp4zmq
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { homeSnapshotCache } from '$reports/utils/projects-sessions/homeSnapshotCache';
import type { HostedBrowser } from '../../utils/development-tooling/browserContext';
import { liveReadMs } from '../../lib/networking-security/hubLiveUpdates';
import { watchWhileVisible } from '../../routes/tracker-overview/overviewClient';
import { homeSnapshot } from './hubHomeClient';
import { hubHomeReads } from './hubHomeReads';
import type { Reading, Readings } from './hubHomeSource.types';

function liveSnapshot(state: Readings) {
	const linked = state.live;
	if (!linked || linked.unlisted || (linked.linked > 0 && !linked.snapshot)) return null;
	const snapshot = linked.snapshot ?? homeSnapshot(state.home);
	return snapshot?.overview.status === 'ready' && !snapshot.incomplete ? snapshot : null;
}

function saveReading(state: Readings, snapshot: OwnerHomeSnapshot) {
	const account = state.account;
	if (!account) return;
	const record = { account, at: Date.now(), snapshot, controlled: state.home?.controlled ?? [] };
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

/** Reads for one signed-in account until the returned stop is called. */
export function readFor(
	browser: HostedBrowser,
	state: Readings,
	reading: Reading,
	account: string
) {
	const { api, session } = browser;
	state.account = account;
	state.cached = homeSnapshotCache.read(account);
	const reads = hubHomeReads({
		api,
		refresh: () => void refresh(state, reading),
		actor: () => (session.actor?.id === account ? account : undefined),
		home: (result) => {
			state.home = result;
			state.now = Date.now();
			if (!result.granted && !result.transient) {
				homeSnapshotCache.clear(account);
				state.cached = null;
				state.fallback = null;
			}
			if (!state.cached && !state.fallback) state.fallback = homeSnapshot(result);
		},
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
		state.fresh = false;
		state.updating = false;
	};
}
