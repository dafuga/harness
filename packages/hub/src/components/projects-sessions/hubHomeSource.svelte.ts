// @harness-uid u_pfflsnhfco
import { getContext, setContext, untrack } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import {
	homeShowsDecision,
	listedHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/homeDirectAgents';
import type {
	HomeChatInput,
	HomeChatReceipt,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import {
	homeSnapshotFreshness,
	readHomeSnapshotCache,
	saveHomeSnapshotCache
} from '$reports/utils/projects-sessions/homeSnapshotCache';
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
	const snapshot = state.live?.snapshot ?? homeSnapshot(state.home);
	return state.cached && snapshot?.overview.status !== 'ready' ? null : snapshot;
}

function saveReading(state: Readings, snapshot: OwnerHomeSnapshot | null | undefined) {
	const account = state.account;
	if (!account) return;
	if (snapshot?.overview.status !== 'ready') return;
	const record = { account, at: Date.now(), snapshot, controlled: state.home?.controlled ?? [] };
	saveHomeSnapshotCache(record);
	state.cached = readHomeSnapshotCache(account);
}

async function refresh(state: Readings, reading: Reading, computersOnly = false) {
	const reads = reading.reads;
	if (!reads) return;
	const turn = ++reading.readTurn;
	state.updating = true;
	await (computersOnly ? reads.computers() : reads.read());
	if (reading.reads !== reads || reading.readTurn !== turn) return;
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
	state.cached = readHomeSnapshotCache(account);
	const reads = hubHomeReads({
		api,
		actor: () => (session.actor?.id === account ? account : undefined),
		home: (result) => {
			state.home = result;
			state.now = Date.now();
			if (result.actorId === account && state.live?.snapshot?.overview.status !== 'ready') {
				saveReading(state, homeSnapshot(result));
			}
		},
		linked: (result) => {
			state.live = result;
			state.now = Date.now();
			saveReading(state, result?.snapshot);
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
		state.account = null;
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
			const decision = message.kind === 'answer' || Boolean(message.armed);
			if (decision && state.cached && !liveSnapshot(state)) {
				await refresh(state, reading);
				if (reads !== reading.reads || !homeShowsDecision(liveSnapshot(state), message))
					return refused;
			}
			return reads.send(message);
		},
		receipt: (id: string) => browser.api.get<HomeChatReceipt>('/api/hub-home/chat', { id }),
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
		updating: false,
		home: null,
		live: null,
		link: null,
		now: Date.now()
	});
	const reading: Reading = { reads: null, readTurn: 0, readAllAt: 0, listeners: new SvelteSet() };
	const account = $derived(wanted());
	const mine = $derived(account === state.account);
	const live = $derived(mine ? liveSnapshot(state) : null);
	const cached = $derived(mine ? state.cached : null);
	const controlled = $derived.by(
		() => (mine && state.home?.controlled) || cached?.controlled || []
	);
	const raw = $derived.by(() => live ?? cached?.snapshot ?? null);
	const freshness = $derived.by(() =>
		homeSnapshotFreshness(live ? null : (cached?.at ?? null), Boolean(raw && state.updating))
	);
	const snapshot = $derived(raw ? listedHomeSnapshot(raw, controlled) : null);
	watchHome(browser, state, reading, () => account);
	return setContext<HubHomeSource>(sourceKey, {
		get home() {
			return mine ? state.home : null;
		},
		get live() {
			return mine ? state.live : null;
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
