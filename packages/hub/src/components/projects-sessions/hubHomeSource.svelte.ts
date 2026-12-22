// @harness-uid u_pfflsnhfco
import { getContext, setContext, untrack } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import {
	homeShowsDecision,
	listedHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/homeDirectAgents';
import type {
	HomeChatInput,
	HomeChatReceipt
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { homeSnapshotFreshness } from '$reports/utils/projects-sessions/homeSnapshotCache';
import type { HostedBrowser } from '../../utils/development-tooling/browserContext';
import { followHubUpdates } from '../../lib/networking-security/hubLiveUpdates';
import type { HubHomeReads } from './hubHomeReads.types';
import type { HubHomeSource, Reading, Readings } from './hubHomeSource.types';

import { readFor, refresh, refreshAll } from './hubHomeReading';

export type { HubHomeSource } from './hubHomeSource.types';

const sourceKey = Symbol('hub-home-source');

function needsDecisionRefresh(message: HomeChatInput, state: Readings) {
	return (
		(message.kind === 'answer' ||
			Boolean(message.armed || message.jobVersion || message.reminderVersion)) &&
		state.cached &&
		!state.fresh
	);
}

function sourceActions(browser: HostedBrowser, state: Readings, reading: Reading) {
	return {
		/** Without a reading there is nothing to send through, so the message is not accepted. */
		async send(message: HomeChatInput): Promise<HomeChatReceipt> {
			const reads = reading.reads;
			const refused = { id: message.id, status: 'refused' } as const;
			if (!reads || browser.session.actor?.id !== state.account) return refused;
			if (needsDecisionRefresh(message, state)) {
				await refresh(state, reading);
				if (
					reads !== reading.reads ||
					!state.fresh ||
					!homeShowsDecision(state.cached?.snapshot ?? null, message)
				)
					return refused;
			}
			return reads.send(message);
		},
		async personalTasks(input: Record<string, unknown>) {
			const { reads } = reading;
			const { account } = state;
			const unavailable = { version: 1, status: 'unavailable' };
			const current = () =>
				reads === reading.reads &&
				account === state.account &&
				account === browser.session.actor?.id;
			if (!account || !reads || !current()) return unavailable;
			const result = await reads.personalTasks(input);
			return current() ? result : unavailable;
		},
		receipt: async (id: string): Promise<HomeChatReceipt> => {
			if (!reading.reads || browser.session.actor?.id !== state.account)
				return { id, status: 'refused' };
			return reading.reads.receipt(id);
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
	wanted: () => string | undefined,
	selected: () => string
) {
	const pushes = $derived(Boolean(state.home?.granted && state.home.live));
	$effect(() => {
		const account = wanted();
		const page = selected();
		if (account) return untrack(() => readFor(browser, state, reading, account, page));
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

function initialReadings(): Readings {
	return {
		account: null,
		cached: null,
		fallback: null,
		fresh: false,
		updating: false,
		home: null,
		live: null,
		link: null,
		now: Date.now()
	};
}

/**
 * Held by the layout, so every page shares one reading and one connection to each linked
 * computer. It reads only while `wanted` names a signed-in account.
 */
export function provideHubHomeSource(
	browser: HostedBrowser,
	wanted: () => string | undefined,
	seed?: { page: string; home: Readings['home'] } | null
): HubHomeSource {
	const state = $state<Readings>(initialReadings());
	const reading: Reading = { reads: null, readTurn: 0, readAllAt: 0, listeners: new SvelteSet() };
	const account = $derived(wanted());
	let currentPage = $state(seed?.page ?? 'home');
	if (seed?.home?.granted && seed.home.actorId === browser.session.actor?.id) {
		state.account = seed.home.actorId ?? null;
		state.page = seed.page;
		state.home = seed.home;
		state.fallback = seed.home.snapshot;
	}
	const mine = $derived(account === state.account && currentPage === state.page);
	const cached = $derived(mine ? state.cached : null);
	const controlled = $derived.by(
		() => (mine && state.home?.granted && state.home.controlled) || cached?.controlled || []
	);
	const raw = $derived(mine ? (cached?.snapshot ?? state.fallback) : null);
	const freshness = $derived.by(() =>
		state.updating === 'background'
			? ''
			: homeSnapshotFreshness(
					state.fresh ? null : (cached?.at ?? null),
					Boolean(raw && state.updating)
				)
	);
	const snapshot = $derived(raw ? listedHomeSnapshot(raw, controlled) : null);
	watchHome(
		browser,
		state,
		reading,
		() => account,
		() => currentPage
	);
	return setContext<HubHomeSource>(sourceKey, {
		selectPage(page) {
			currentPage = page;
		},
		get home() {
			return mine ? state.home : null;
		},
		get live() {
			if (!mine) return null;
			const computers = state.live ?? { linked: 0, answered: 0, unlisted: true as const };
			return raw ? { ...computers, snapshot: raw } : state.live;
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
