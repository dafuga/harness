<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '$reports/components/explorer-ui/explorer-kit/Pill.svelte';
	import ListRow from './ListRow.svelte';
	import NeedsReviewBox from './NeedsReviewBox.svelte';
	import StateBox from './StateBox.svelte';
	import type { ListNotice } from './listRow.types';
	let {
		id,
		title,
		project,
		time,
		status,
		tone = '',
		layout = 'card',
		selected = false,
		context,
		summary,
		open,
		action,
		map,
		review,
		notice
	}: {
		id: string;
		title: string;
		project?: string;
		time?: string;
		status: string;
		tone?: string;
		layout?: 'card' | 'row' | 'home';
		selected?: boolean;
		context?: string;
		summary?: string;
		open: (event: MouseEvent) => void;
		action?: { label: string; tone?: 'ok'; run: (event: MouseEvent) => void };
		map?: { state: 'on' | 'offer'; tk?: { s: string }[] };
		/** A build that missed its design match; the line says by how much. */
		review?: string;
		/** Loading or failed, drawn in place of the task. */
		notice?: ListNotice;
	} = $props();
	const mapTickets = $derived.by(() => {
		const order = ['done', 'work', 'you', 'wait', 'ready'];
		const rank = (s: string) => {
			const i = order.indexOf(s);
			return i < 0 ? order.length : i;
		};
		return [...(map?.tk ?? [])].sort((a, b) => rank(a.s) - rank(b.s));
	});
	const mapColor = (s: string) =>
		(
			{
				done: 'var(--ok)',
				work: 'var(--info)',
				you: 'var(--warn)',
				wait: 'var(--raised)',
				ready: 'var(--raised)'
			} as Record<string, string>
		)[s] ?? 'var(--raised)';
	const mapDone = $derived(mapTickets.filter((t) => t.s === 'done').length);
	const mapWork = $derived(mapTickets.filter((t) => t.s === 'work').length);
	const mapLabel = $derived(
		`Map: ${mapDone} of ${mapTickets.length} · ${mapWork} agent${mapWork === 1 ? '' : 's'} working`
	);
</script>

{#snippet cardDetails()}
	{#if context}<hx-div class="mut">{context}</hx-div>{/if}
	{#if summary}<hx-div class="mut">{summary}</hx-div>{/if}
	{#if review}
		<hx-div class="rvm"><NeedsReviewBox compact /><hx-span class="mut">{review}</hx-span></hx-div>
	{/if}
	{#if map?.state === 'offer'}
		<hx-div class="mut">Big task, needs a map</hx-div>
	{:else if map?.state === 'on' && mapTickets.length}
		<hx-div class="mgrid">
			<hx-div class="mbar" role="img" aria-label={mapLabel}>
				{#each mapTickets as ticket, i (i)}<hx-span
						class="map-ticket"
						aria-hidden="true"
						style={`background:${mapColor(ticket.s)}`}
					></hx-span>{/each}
			</hx-div>
			<hx-div class="mut">{mapLabel}</hx-div>
		</hx-div>
	{/if}
{/snippet}
{#snippet actionButton()}
	{#if action}<hx-button
			type="button"
			class={'btn sm' + (action.tone ? ' ' + action.tone : '')}
			onclick={action.run}>{action.label}</hx-button
		>{/if}
{/snippet}
{#if notice?.loading || notice?.error}
	<hx-article class="tc" data-part="TaskCard" data-harness-component="task-card" aria-busy={notice.loading}>
		<StateBox {notice} />
	</hx-article>
{:else}
	<hx-article
		class={layout === 'home'
			? undefined
			: layout === 'row'
				? 'tk-row' + (action ? ' has-action' : '') + (selected ? ' sel' : '')
				: 'tc' + (selected ? ' sel' : '')}
		data-part="TaskCard"
		data-harness-component="task-card"
		data-task-id={id}
	>
		{#if layout === 'home' && (map || review || context)}
			<ListRow
				{title}
				dotColor={tone === 'ok' ? 'ok' : 'warn'}
				{open}
				buttons={action ? [{ label: action.label, tone: action.tone }] : []}
				buttonTapped={(_, event) => action?.run(event)}
			>
				{#snippet meta()}
					<hx-span class="sub">{[project, status].filter(Boolean).join(' · ')}</hx-span>
					{@render cardDetails()}
				{/snippet}
			</ListRow>
		{:else if layout === 'home'}
			<ListRow
				{title}
				quietLine={[project, status].filter(Boolean).join(' · ')}
				dotColor={tone === 'ok' ? 'ok' : 'warn'}
				{open}
				buttons={action ? [{ label: action.label, tone: action.tone }] : []}
				buttonTapped={(_, event) => action?.run(event)}
			/>
		{:else if layout === 'row'}
			<hx-i class={'dot ' + tone} aria-hidden="true"></hx-i>
			<hx-div class="tk-main">
				<hx-button type="button" class="ttl tk-title" onclick={open}>{title}</hx-button>
				<hx-div class="tk-sub">{[project, status].filter(Boolean).join(' · ')}</hx-div>
				{@render cardDetails()}
			</hx-div>
			{#if action}
				{@render actionButton()}
			{:else if time}
				<hx-span class="mut tk-time">{time}</hx-span>
			{/if}
		{:else}
			<hx-div class="top"
				><Pill variant="compact">{project}</Pill><hx-span class="sp"></hx-span>{time}</hx-div
			>
			<hx-button type="button" class="ttl" onclick={open}>{title}</hx-button>
			<hx-div class="model"><hx-i class={'dot ' + tone}></hx-i>{status}</hx-div>
			{@render cardDetails()}
			{@render actionButton()}
		{/if}
	</hx-article>
{/if}

<style>
	:global(.tc .mgrid),
	:global(.tk-row .mgrid),
	:global(.oh-group .mgrid) {
		display: grid;
		gap: var(--hx-space-5);
	}
	:global(.tc .mbar),
	:global(.tk-row .mbar),
	:global(.oh-group .mbar) {
		display: flex;
		gap: var(--hx-space-3);
	}
	:global(.tc .mbar .map-ticket),
	:global(.tk-row .mbar .map-ticket),
	:global(.oh-group .mbar .map-ticket) {
		flex: 1;
		height: 7px;
		border-radius: var(--hx-radius-xsmall);
	}
	:global(.tk-row) {
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
		padding: var(--hx-space-12) 0;
		border-top: var(--hx-border-thin) solid var(--line);
	}
	:global(.tk-row .dot) {
		flex: none;
		width: 8px;
		height: 8px;
	}
	:global(.tk-row .tk-main) {
		flex: 1;
		min-width: 0;
		text-align: left;
	}
	:global(.tk-row .tk-title) {
		font-size: var(--hx-type-size-setting);
		font-weight: var(--hx-style-weight-semibold);
		text-align: left;
	}
	:global(.tk-row .tk-sub) {
		font-size: var(--hx-type-size-compact-plus);
		color: var(--ink3);
		margin-top: var(--hx-space-3);
	}
	:global(.tk-row .tk-time) {
		flex: none;
	}
	@media (max-width: 760px) {
		:global(.tk-row.has-action) {
			flex-wrap: wrap;
		}
		:global(.tk-row.has-action .tk-main) {
			flex-basis: calc(100% - 20px);
		}
		:global(.tk-row.has-action .btn) {
			margin-left: var(--hx-space-20);
		}
		:global(.tk-row .tk-time) {
			display: none;
		}
	}
	:global(.opus-tasks .page .tlist) { flex: 1; min-height: 0; display: grid; grid-auto-rows: max-content; gap: var(--hx-space-14); align-content: start; overflow-y: auto; }
	:global(.opus-tasks .page .tlist .col) { background: var(--surface, var(--raised)); border: var(--hx-border-thin) solid var(--line); border-radius: var(--hx-radius-xlarge); padding: var(--hx-space-16); min-height: max-content; }
	:global(.opus-tasks .page .tlist .col .tlist-head) { display: flex; align-items: center; text-align: left; padding: 0 0 var(--hx-space-10); font-weight: var(--hx-style-weight-demibold); font-size: var(--hx-type-size-base); }
	:global(.opus-tasks .page .tlist .col .tlist-head .n) { margin-left: auto; }
	:global(.opus-tasks .page .tlist .col ul:not(.tb-win)) { display: block; margin: 0; padding: 0; overflow: visible; flex: none; list-style: none; }
	@media (max-width: 640px) { :global(.opus-tasks .page .tlist .col) { padding: var(--hx-space-14); } }
</style>
