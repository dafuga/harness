<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { getContext, onMount, untrack } from 'svelte';
	import { browserShownStates } from '../../../../../remote/src/index';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import PrivateBrowserAsk from './PrivateBrowserAsk.svelte';
	import PrivateBrowserBar from './PrivateBrowserBar.svelte';
	import PrivateBrowserCover from './PrivateBrowserCover.svelte';
	import PrivateBrowserPanel from './PrivateBrowserPanel.svelte';
	import PrivateBrowserScreen from './PrivateBrowserScreen.svelte';
	import PrivateBrowserTyping from './PrivateBrowserTyping.svelte';
	import { PrivateBrowserSession } from './PrivateBrowserSession';
	import { controlSize } from './PrivateBrowserScreen';
	import StatusLabel from './StatusLabel.svelte';
	import { privateBrowserConnectKey, statusLabel } from './PrivateBrowserViewer';
	import type {
		PrivateBrowserAskKind,
		PrivateBrowserConnect,
		PrivateBrowserViewerProps,
		PrivateBrowserViewerView
	} from './PrivateBrowserViewer.types';
	import './PrivateBrowserViewer.css';
	import './PrivateBrowserPage.css';

	let p: PrivateBrowserViewerProps = $props();
	let view = $state.raw<PrivateBrowserViewerView>({ state: 'connecting' });
	let session: PrivateBrowserSession | undefined;
	let whole = $state<HTMLElement>();
	let page = $state<HTMLElement>();
	let mounted = $state(false);
	let ask = $state<PrivateBrowserAskKind | null>(null);
	let reloaded = $state(false);
	let taps = $state(0);
	let endsAt = $state(0);
	let now = $state(0);
	/** What is left of the screen while a phone's keyboard is up. */
	let room = $state<number>();

	const label = $derived(statusLabel(view));
	const shown = $derived((browserShownStates as readonly string[]).includes(view.state));
	const controlling = $derived(view.state === 'controlling');
	const lease = $derived(controlling ? view.status?.lease : undefined);
	const left = $derived(Math.max(0, endsAt - now));

	/** Loaded only by the host app (Hub) on open: the server draws "Connecting" and opens nothing. */
	const hostConnect = getContext<PrivateBrowserConnect | undefined>(privateBrowserConnectKey);
	const connect: PrivateBrowserConnect = (target, hooks) => {
		const fn = p.connect ?? hostConnect;
		if (!fn) return Promise.reject(new Error('Private browser connector is unavailable.'));
		return fn(target, hooks);
	};
	function show(next: PrivateBrowserViewerView) {
		const { state } = view;
		view = next;
		now = Date.now();
		if (next.status?.lease) endsAt = now + next.status.lease.endsInMs;
		if (next.state === state) return;
		if (next.state !== 'controlling' && ask === 'reload') ask = null;
		if (!(browserShownStates as readonly string[]).includes(next.state)) ask = null;
		p.statechanged?.(next.state);
		if (next.state === 'ended') p.ended?.(next.status?.saved === true);
	}
	/** One session per browser: a new address closes the old one and gives its control back first. */
	$effect(() => {
		const { hostId, sessionId } = p;
		if (!mounted) return;
		return untrack(() => {
			const mine = new PrivateBrowserSession({ hostId, sessionId }, connect, show);
			session = mine;
			view = { state: 'connecting' };
			ask = null;
			reloaded = false;
			void mine.open();
			return () => mine.close();
		});
	});
	onMount(() => {
		mounted = true;
		const timer = setInterval(() => (now = Date.now()), 500);
		const screen = window.visualViewport;
		const fit = () => (room = screen && screen.height < window.innerHeight - 80 ? screen.height : undefined);
		screen?.addEventListener('resize', fit);
		return () => {
			clearInterval(timer);
			screen?.removeEventListener('resize', fit);
		};
	});
	function take() {
		if (whole && page) void session?.take(controlSize(whole.clientWidth, page));
	}
	function confirmed() {
		if (ask === 'reload') {
			reloaded = true;
			void session?.reload();
		} else void session?.end();
		ask = null;
	}
	const close = () => p.closed?.('');
</script>

<hx-section
	bind:this={whole} class="pb" data-part="PrivateBrowserViewer" data-state={view.state} aria-label="Private browser"
	style:max-height={room ? `${room}px` : undefined}
>
	<hx-header class="pb-head">
		<hx-button type="button" class="pb-icon" title="Close. The browser keeps running." aria-label="Close" onclick={close}>
			<HarnessIcon name="close" />
		</hx-button>
		<hx-div class="pb-title">
			<hx-h2>{p.title}</hx-h2>
			{#if p.taskTitle}<hx-p>{p.taskTitle}</hx-p>{/if}
		</hx-div>
		<hx-div role="status"><StatusLabel state={label.state} label={label.label} /></hx-div>
	</hx-header>
	<hx-div class="pb-body" class:pb-alone={!shown}>
		<hx-div class="pb-view">
			<PrivateBrowserBar
				address={shown ? view.status?.address : undefined} {lease} {left}
				onPage={(to) => session?.send({ type: 'page', to })} onExtend={() => session?.extend()}
			/>
			<hx-div class="pb-space" bind:this={page}>
				{#if shown}
					<PrivateBrowserScreen
						frame={view.frame} title={p.title} active={controlling} field={lease?.field}
						hidden={!view.status?.address && view.state !== 'watching' && !controlling}
						stopping={view.state === 'taking-control'}
						onInput={(event) => {
							if (event.type === 'tap') taps++;
							session?.send(event);
						}}
					/>
				{:else}
					<PrivateBrowserCover {view} computerName={p.computerName} onRetry={() => void session?.open()} onClose={close} />
				{/if}
				{#if view.ranOut}
					<hx-p class="pb-toast" role="status">Your time ran out, so the result is being checked.</hx-p>
				{/if}
			</hx-div>
			{#if controlling}
				<PrivateBrowserTyping field={lease?.field} {taps} onInput={(event) => session?.send(event)} />
			{/if}
		</hx-div>
		{#if shown}
			<PrivateBrowserPanel
				{view} {left} computerName={p.computerName} agentName={p.agentName}
				reloadable={controlling && view.status?.reloadable === true && !reloaded}
				canUseSavedCard={p.canUseSavedCard === true}
				cardStatus={p.cardStatus}
				onTake={take} onHandBack={() => { session?.handBack(); p.onHandBack?.(); }}
				onUseSavedCard={p.onUseSavedCard}
				onReload={() => (ask = 'reload')} onEnd={() => (ask = 'end')}
			/>
		{/if}
	</hx-div>
	{#if ask}<PrivateBrowserAsk kind={ask} onYes={confirmed} onNo={() => (ask = null)} />{/if}
</hx-section>
