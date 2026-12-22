<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import './ContainerBrowserView.css';
	import EmptyMessage from './EmptyMessage.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import { readHttpsSite } from './readHttpsSite';
	import type { ContainerBrowserViewProps } from './ContainerBrowserView.types';

	let {
		title = '',
		subtitle = '',
		state = 'waiting',
		url = '',
		canBack = false,
		canForward = false,
		disabled = false,
		children,
		onBack,
		onForward,
		onReload,
		onTakeOver,
		onHandBack,
		onStop,
		onRestart
	}: ContainerBrowserViewProps = $props();

	const views = {
		waiting: {
			pill: 'waiting',
			label: 'Waiting for your phone',
			empty: 'Approve on your phone to open the browser.'
		},
		opening: {
			pill: 'active',
			label: 'Opening',
			empty: 'The browser computer is opening the encrypted profile.'
		},
		live: { pill: 'active', label: 'Live · agent working', empty: '' },
		takeover: { pill: 'ready', label: 'Private: the agent cannot see or type', empty: '' },
		done: { pill: 'ready', label: 'Handed back', empty: '' },
		denied: { pill: 'error', label: 'Denied', empty: 'Nothing was opened.' }
	};
	const view = $derived(
		Object.hasOwn(views, state)
			? views[state as keyof typeof views]
			: { pill: 'unavailable', label: 'Unavailable', empty: 'Browser session status unavailable.' }
	);
	const open = $derived(state === 'live' || state === 'takeover');
	const site = $derived(readHttpsSite(url));
	const actions = $derived(
		(state === 'live'
			? [
					{ label: 'Take over', run: onTakeOver, kind: 'primary' },
					{ label: 'Stop session', run: onStop, kind: 'stop' }
				]
			: state === 'takeover'
				? [
						{ label: 'Hand back to agent', run: onHandBack, kind: 'primary' },
						{ label: 'Stop session', run: onStop, kind: 'stop' }
					]
				: state === 'done' || state === 'denied'
					? [{ label: 'Start again', run: onRestart, kind: 'plain' }]
					: []
		).filter((action) => action.run)
	);
	const moves = $derived([
		{ label: 'Back', path: 'M15 5l-7 7 7 7', run: onBack, on: open && canBack },
		{ label: 'Forward', path: 'M9 5l7 7-7 7', run: onForward, on: open && canForward },
		{ label: 'Load again', path: 'M20 12a8 8 0 1 1-2.5-5.8M20 4v5h-5', run: onReload, on: open }
	]);
</script>

<hx-section
	class="cbv"
	data-part="ContainerBrowserView"
	data-harness-component="container-browser-view"
	data-state={state}
	aria-label="Protected browser"
>
	<hx-header class="cbv-head">
		<hx-h3>{title || 'Protected browser'}</hx-h3>
		<StatusLabel state={view.pill} label={view.label} />
	</hx-header>
	{#if subtitle}<hx-p class="cbv-note">{subtitle}</hx-p>{/if}
	<hx-div class="cbv-bar">
		{#each moves as move (move.label)}
			<hx-button
				type="button"
				class="cbv-move"
				aria-label={move.label}
				disabled={disabled || !move.on || !move.run}
				onclick={() => move.run?.()}
			>
				<hx-svg
					viewBox="0 0 24 24"
					width="16"
					height="16"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					aria-hidden="true"><hx-svg-path d={move.path} /></hx-svg
				>
			</hx-button>
		{/each}
		<hx-span class="cbv-url">{site?.display ?? 'Address unavailable'}</hx-span>
	</hx-div>
	<hx-div class="cbv-page">
		{#if (open || state === 'done') && children}
			{@render children()}
		{:else}
			<EmptyMessage text={view.empty || 'No picture of the page yet.'} />
		{/if}
	</hx-div>
	{#if actions.length}
		<hx-footer class="cbv-actions">
			{#each actions as action (action.label)}
				<hx-button
					type="button"
					class={'cbv-btn cbv-' + action.kind}
					{disabled}
					onclick={() => action.run?.()}>{action.label}</hx-button
				>
			{/each}
		</hx-footer>
	{/if}
</hx-section>
