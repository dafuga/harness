<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import '$reports/lib/styles/hub-home/opus-home.css';
	import type { BrowserFacts } from '../../../../../remote/src/models/networking-security/RemoteBrowser.types';
	import type { PrivateBrowserListItem } from './PrivateBrowserViewer.types';
	import PageHeader from './PageHeader.svelte';
	import ListGroup from './ListGroup.svelte';
	import ListRow from './ListRow.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import StatusLabel from './StatusLabel.svelte';

	let {
		title,
		summary,
		none,
		group,
		empty,
		sessions,
		select
	}: {
		title: string;
		summary: string;
		none: string;
		group: string;
		empty: string;
		sessions: (PrivateBrowserListItem & BrowserFacts)[];
		select: (id: string) => void;
	} = $props();

	// Registered computers without an active session stay off the open list.
	const rows = $derived(sessions.filter((item) => item.online && item.state));
	const labels = {
		live: { state: 'ready', label: 'Live' },
		needs: { state: 'needs-you', label: 'Needs you' },
		paused: { state: 'paused', label: 'Paused' }
	};
	function description(item: BrowserFacts) {
		const agent = item.agentName || 'The agent';
		const detail =
			item.state === 'live'
				? agent + ' is working in it'
				: item.state === 'needs'
					? agent + ' needs you'
					: agent + ' is paused';
		return [detail, item.taskTitle].filter(Boolean).join(' · ');
	}
</script>

<hx-div class="browser-sessions" data-part="BrowserSessionList">
	<PageHeader {title} summary={rows.length ? rows.length + ' ' + summary : none} />
	<ListGroup title={group}>
		{#each rows as item (item.sessionId)}
			<ListRow
				title={item.title}
				quietLine={description(item)}
				openPopup="dialog"
				open={() => select?.(item.sessionId)}
			>
				{#snippet lead()}
					<hx-span class="session-icon" aria-hidden="true">
						<hx-svg
							width="17"
							height="17"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.6"
							stroke-linecap="round"
						>
							<hx-svg-rect x="3" y="4.5" width="18" height="15" rx="2.2" />
							<hx-svg-path d="M3 9h18M6 6.8h.01M8.5 6.8h.01" />
						</hx-svg>
					</hx-span>
				{/snippet}
				{#snippet actions()}{#if item.state}<StatusLabel {...labels[item.state]} />{/if}{/snippet}
			</ListRow>
		{:else}
			<EmptyMessage text={empty} />
		{/each}
	</ListGroup>
</hx-div>

<style>
	.session-icon {
		display: grid;
		place-items: center;
		flex: 0 0 var(--hx-space-34);
		height: var(--hx-space-34);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-hub-inset);
		color: var(--hx-color-text-muted);
	}
	.browser-sessions {
		display: grid;
		gap: var(--hx-space-18);
		--oh-card: var(--hx-color-hub-surface);
	}
	.browser-sessions :global(.head h1) {
		margin: 0;
		font-size: var(--hx-type-size-page-title);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-tight);
	}
	.browser-sessions :global(.head .sub) {
		margin: var(--hx-space-2) 0 0;
	}
	.browser-sessions :global(.oh-group-head) {
		margin-bottom: var(--hx-space-12);
	}
	.browser-sessions :global(.li) {
		position: relative;
		flex-wrap: nowrap;
		border-top: var(--hx-border-thin) solid var(--oh-line);
	}
	.browser-sessions :global(.li strong) {
		display: block;
		font-size: var(--hx-type-size-md);
		line-height: var(--hx-style-leading-snug);
	}
	.browser-sessions :global(.li .sub) {
		font-size: var(--hx-type-size-sm);
		line-height: var(--hx-style-leading-normal);
	}
	.browser-sessions :global(.li .status-label) {
		flex-shrink: 0;
		white-space: nowrap;
	}
	@media (max-width: 640px) {
		.browser-sessions {
			gap: var(--hx-space-16);
		}
		.browser-sessions :global(.head .sub) {
			margin: 0;
		}
		.browser-sessions :global(.head h1) {
			display: none;
		}
		.browser-sessions :global(.oh-group) {
			padding: var(--hx-space-14);
		}
	}
	.browser-sessions :global(.li button::after) {
		content: '';
		position: absolute;
		inset: 0;
	}
	.browser-sessions :global(.li .t) {
		overflow-wrap: anywhere;
	}
</style>
