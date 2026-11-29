// @harness-uid u_dqadrv4cdn
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { homeSnapshotCache } from '$reports/utils/projects-sessions/homeSnapshotCache';
import { homeSnapshot } from './hubHomeClient';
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
	const display = { ...snapshot };
	delete display.cosTranscript;
	const record = {
		account,
		at: Date.now(),
		snapshot: display,
		controlled: state.home?.controlled ?? []
	};
	homeSnapshotCache.save(record);
	state.cached = record;
}

export async function refreshHomeReading(state: Readings, reading: Reading, computersOnly = false) {
	const reads = reading.reads;
	if (!reads) return;
	const turn = ++reading.readTurn;
	state.fresh = false;
	state.updating = true;
	await (computersOnly ? reads.computers() : reads.read());
	if (reading.reads !== reads || reading.readTurn !== turn) return;
	state.fresh = recordReading(state);
	state.updating = false;
}

function recordReading(state: Readings) {
	const snapshot = liveSnapshot(state);
	if (snapshot) saveReading(state, snapshot);
	else if (!state.cached && !state.fallback)
		state.fallback = state.live?.snapshot ?? homeSnapshot(state.home);
	return Boolean(snapshot);
}
