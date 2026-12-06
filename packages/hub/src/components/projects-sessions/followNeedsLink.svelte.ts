// @harness-uid u_edh24hc4bb
import type {} from '@sveltejs/kit';
import { onMount, tick, untrack } from 'svelte';
import { replaceState } from '$app/navigation';
import { needsTarget } from './hubHomeNeedsTarget';
import type { NeedsLinkHome } from './followNeedsLink.svelte.types';

/** The linked computers answer within this; after it, the list is shown as it stands. */
const patienceMs = 20_000;

/** Used once: a reload of the page must not reopen the chat. */
function forgetAddress() {
	const url = new URL(location.href);
	if (!url.searchParams.has('needs')) return;
	url.searchParams.delete('needs');
	// eslint-disable-next-line svelte/no-navigation-without-resolve -- The current address already contains the app base.
	replaceState(url, {});
}

/** The Tasks shortcut also selects the Needs you column on a compact board. */
const needsShortcut = () =>
	document.querySelector<HTMLElement>('.hb-stat-needs, .hb-segment[data-column=needs]');

async function showNeeds(home: NeedsLinkHome) {
	if (home.dialog) home.close();
	home.showTasks();
	await tick();
	needsShortcut()?.click();
	await tick();
}

function showList() {
	const list = document.getElementById('hh-needs-title')?.closest('section');
	list?.scrollIntoView({ block: 'start' });
	list?.querySelector<HTMLElement>('.hh-needs-talk')?.focus({ preventScroll: true });
}

function showAsk(itemId: string, home: NeedsLinkHome) {
	// A filtered or off-screen card can still open in chat.
	const trigger = [
		document.getElementById(`hh-ask-${itemId}`),
		needsShortcut(),
		document
			.getElementById('hh-needs-title')
			?.closest('section')
			?.querySelector<HTMLElement>('.hh-needs-talk')
	].find((element) => element?.getClientRects().length);
	if (trigger) home.openAsk(trigger, itemId);
}

/** Hears the address a notification opened, and the worker's message to an open tab. */
function listen(follow: (needs: string) => void, reload: () => void) {
	const named = new URL(location.href).searchParams.get('needs');
	if (named) follow(named);
	const hear = ({ data }: MessageEvent) => {
		if (data?.type !== 'harness:needs-you' || typeof data.needs !== 'string') return;
		follow(data.needs);
		// An open tab may not have read the new decision yet.
		reload();
	};
	const worker = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
	worker?.addEventListener('message', hear);
	worker?.startMessages();
	return () => worker?.removeEventListener('message', hear);
}

/**
 * Takes a clicked notification to Chief of Staff chat, or to the needs-you list. Call it
 * while Home initialises; `home` is read again as Home's asks arrive.
 */
export function followNeedsLink(home: () => NeedsLinkHome): void {
	let needs = $state<string | null>(null);
	let waited = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	function follow(value: string) {
		clearTimeout(timer);
		waited = false;
		needs = value;
		timer = setTimeout(() => (waited = true), patienceMs);
	}

	onMount(() => {
		const stop = listen(follow, () => home().reload());
		return () => {
			clearTimeout(timer);
			stop();
		};
	});

	$effect(() => {
		const target = needsTarget(needs, home().asks, waited);
		if (target.kind === 'wait') return;
		untrack(() => {
			clearTimeout(timer);
			needs = null;
			forgetAddress();
			if (target.kind === 'none') return;
			const current = home();
			void showNeeds(current).then(() => {
				if (target.kind === 'ask') showAsk(target.itemId, current);
				else showList();
			});
		});
	});
}
