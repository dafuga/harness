// @harness-uid u_pfflsnhfco
import { getContext, setContext, untrack } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import {
	resolveHomeDecision,
	listedHomeSnapshot
} from '../../../../reports/src/lib/projects-sessions/hub-home/homeDirectAgents';
import type {
	HomeChatInput,
	HomeChatReceipt,
	OwnerHomeSnapshot
} from '../../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import {
	homeSnapshotCache,
	homeSnapshotFreshness
} from '../../../../reports/src/utils/projects-sessions/homeSnapshotCache';
import type { HostedBrowser } from '../../utils/development-tooling/browserContext';
import { followHubUpdates, liveReadMs } from '../../lib/networking-security/hubLiveUpdates';
import { watchWhileVisible } from '../../routes/tracker-overview/overviewClient';
import { homeSnapshot } from './hubHomeClient';
import { hubHomeReads } from './hubHomeReads';
import type { HubHomeReads } from './hubHomeReads.types';
import type { HubHomeSource, Reading, Readings } from './hubHomeSource.types';

export type { HubHomeSource } from './hubHomeSource.types';

const sourceKey = Symbol('hub-home-source');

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

async function refresh(state: Readings, reading: Reading, computersOnly = false) {
	const reads = reading.reads;
	if (!reads) return;
	const turn = ++reading.readTurn;
	state.fresh = false;
	state.updating = true;
	await (computersOnly ? reads.computers() : reads.read());
	if (reading.reads !== reads || reading.readTurn !== turn) return;
	const snapshot = liveSnapshot(state);
	if (snapshot) saveReading(state, snapshot);
	else if (!state.cached && !state.fallback)
		state.fallback = state.live?.snapshot ?? homeSnapshot(state.home);
	state.fresh = Boolean(snapshot);
	state.updating = false;
}

function refreshAll(state: Readings, reading: Reading) {
	if (!reading.reads) return;
	state.now = reading.readAllAt = Date.now();
	void refresh(state, reading);
	for (const listener of reading.listeners) listener();
}

/** Reads for one signed-in account until the returned stop is called. */
function readFor(browser: HostedBrowser, state: Readings, reading: Reading, account: string) {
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
		state.home = state.live = state.cached = null;
		state.fallback = null;
		state.account = null;
		state.fresh = false;
		state.updating = false;
	};
}

function sourceActions(browser: HostedBrowser, state: Readings, reading: Reading) {
	return {
		/** Without a reading there is nothing to send through, so the message is not accepted. */
		async send(message: HomeChatInput): Promise<HomeChatReceipt> {
			const reads = reading.reads;
			const refused = { id: message.id, status: 'refused' } as const;
			if (!reads || browser.session.actor?.id !== state.account) return refused;
			const account = state.account;
			const answer = message.kind === 'answer';
			if ((answer || message.armed) && state.cached) {
				if (!state.fresh) await refresh(state, reading);
				if (reads !== reading.reads || !state.fresh || browser.session.actor?.id !== account)
					return refused;
				const resolved = resolveHomeDecision(state.cached?.snapshot ?? null, message);
				if (!resolved) return refused;
				message = resolved;
			}
			const result = await reads.send(message);
			if (answer && result.status === 'refused' && reads === reading.reads)
				await refresh(state, reading);
			return result;
		},
		async receipt(id: string) {
			const reads = reading.reads;
			const result = await browser.api.get<HomeChatReceipt>('/api/hub-home/chat', { id });
			if (result.status === 'refused' && reads === reading.reads) await refresh(state, reading);
			return result;
		},
		readDocument: (async (request) =>
			(await reading.reads?.readDocument(request)) ?? null) as HubHomeReads['readDocument'],
		refresh: () => refreshAll(state, reading),
		setControlled(controlled: string[]) {
			if (state.home) state.home = { ...state.home, controlled };
		},
		reread: () => void refresh(state, reading),
		onRefresh(listener: () => void) {
			reading.listeners.add(listener);
			// A page that arrives after the reading began has missed its first beat.
			if (reading.reads) listener();
			return () => void reading.listeners.delete(listener);
		}
	};
}

function watchHome(
	browser: HostedBrowser,
	state: Readings,
	reading: Reading,
	wanted: () => string | undefined
) {
	const pushes = $derived(Boolean(state.home?.granted && state.home.live));
	$effect(() => {
		const account = wanted();
		if (account) return untrack(() => readFor(browser, state, reading, account));
	});
	$effect(() => {
		if (!pushes) return;
		const stop = followHubUpdates({
			changed: () => ((state.now = Date.now()), void refresh(state, reading)),
			state: (link) => (state.link = link)
		});
		return () => {
			stop();
			state.link = null;
		};
	});
}

/**
 * Held by the layout, so every page shares one reading and one connection to each linked
 * computer. It reads only while `wanted` names a signed-in account.
 */
export function provideHubHomeSource(
	browser: HostedBrowser,
	wanted: () => string | undefined
): HubHomeSource {
	const state = $state<Readings>({
		account: null,
		cached: null,
		fallback: null,
		fresh: false,
		updating: false,
		home: null,
		live: null,
		link: null,
		now: Date.now()
	});
	const reading: Reading = { reads: null, readTurn: 0, readAllAt: 0, listeners: new SvelteSet() };
	const account = $derived(wanted());
	const mine = $derived(account === state.account);
	const cached = $derived(mine ? state.cached : null);
	const controlled = $derived.by(
		() => (mine && state.home?.granted && state.home.controlled) || cached?.controlled || []
	);
	const raw = $derived(mine ? (cached?.snapshot ?? state.fallback) : null);
	const freshness = $derived.by(() =>
		homeSnapshotFreshness(state.fresh ? null : (cached?.at ?? null), Boolean(raw && state.updating))
	);
	const snapshot = $derived(raw ? listedHomeSnapshot(raw, controlled) : null);
	watchHome(browser, state, reading, () => account);
	return setContext<HubHomeSource>(sourceKey, {
		get home() {
			return mine ? state.home : null;
		},
		get live() {
			if (!mine) return null;
			return raw ? { linked: 0, answered: 0, ...state.live, snapshot: raw } : state.live;
		},
		get link() {
			return state.link;
		},
		get now() {
			return state.now;
		},
		get freshness() {
			return freshness;
		},
		get snapshot() {
			return snapshot;
		},
		get controlled() {
			return controlled;
		},
		...sourceActions(browser, state, reading)
	});
}

export function hubHomeSource(): HubHomeSource {
	return getContext<HubHomeSource>(sourceKey);
}
