<!-- @harness-view overview -->
<!-- @harness-uid u_computersp86 -->
<script module lang="ts">
	export { computersPageExample as example } from './HubComputersPage.examples';
</script>

<script lang="ts">
	import LoadMeter from '../components/shared-primitives/LoadMeter.svelte';
	import DetailList from '$reports/components/shared-primitives/DetailList.svelte';
	import { actionLabel } from '../../lib/factories/ComputersFactory';
	import type {
		ComputerCard,
		ComputerModeAction
	} from '../../lib/factories/ComputersFactory.types';
	import {
		type ComputerRunRow,
		cardSubtitle,
		computerRunRows,
		derivedSummary,
		diskDetailLine,
		formatLastSeen,
		idleCopy,
		memoryDetailLine
	} from './HubComputersPage.examples';
	import type { HubComputersPageProps } from './HubComputersPage.types';

	let {
		computers = [],
		loading = false,
		errorMessage = null,
		pendingComputerId = null,
		pendingAction = null,
		summary = null,
		readOnly = false,
		onRefresh,
		onModeIntent
	}: HubComputersPageProps = $props();

	let now = $state(Date.now());
	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 10_000);
		return () => clearInterval(timer);
	});

	let selectedId = $state<string | null>(null);
	const selected = $derived(computers.find((c) => c.id === selectedId) ?? null);
	const canShowAction = (card: ComputerCard) =>
		!readOnly && card.online && card.canControl && Boolean(onModeIntent);
	const isPrimaryAction = (action: ComputerModeAction) => action === 'resume';
	const modeHelp = [
		{
			key: 'Drain',
			value:
				'Lets running work finish and starts nothing new. Use it before a restart or an update.'
		},
		{
			key: 'Pause',
			value:
				'Stops everything now. Agents continue where they were when you resume, and tests start again.'
		}
	];
	const detailRows = (card: ComputerCard) => [
		...(card.system ? [{ key: 'System', value: card.system }] : []),
		{
			key: 'Last seen',
			value: (card.seenLabel || formatLastSeen(card.lastSeenAt, now)).replace(/^(Last seen|Seen) /, '')
		},
		...(card.reasons?.length ? [{ key: 'Notes', value: card.reasons.join(' · ') }] : [])
	];
</script>

{#snippet runIcon(lead: 'agents' | 'okc')}
	<span class="hx-icon" aria-hidden="true">
		{#if lead === 'agents'}
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
				<circle cx="9" cy="8.5" r="3.2" /><path
					d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"
				/><circle cx="16.8" cy="9.5" r="2.3" /><path d="M16.5 14.3c2 .4 3.5 1.8 4 4.2" />
			</svg>
		{:else}
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
				<circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-5" />
			</svg>
		{/if}
	</span>
{/snippet}

{#snippet runRow(run: ComputerRunRow)}
	<div class="hx-run-row">
		{@render runIcon(run.lead)}
		<div class="hx-run-copy">
			<strong>{run.title}</strong><span class="hx-muted">{run.sub}</span>
		</div>
		{#if run.end}<span class="hx-muted">{run.end}</span>{/if}
	</div>
{/snippet}

{#snippet modeButtons(card: ComputerCard)}
	{#each card.availableActions as action (action)}
		{@const isPending = pendingComputerId === card.id && pendingAction === action}
		{@const label = actionLabel(action, card.status)}
		<button
			type="button"
			class="hx-btn"
			class:is-primary={isPrimaryAction(action)}
			disabled={pendingComputerId === card.id}
			onclick={() => onModeIntent?.(card, action)}>{isPending ? `${label}…` : label}</button
		>
	{/each}
{/snippet}

<main data-part="ComputersPage" class="hx-page" aria-label="Computers">
	<header class="hx-head">
		<div class="hx-head-copy">
			<h1>Computers</h1>
			{#if computers.length === 0}
				<p class="hx-muted hx-summary hx-summary-blank" aria-hidden="true"></p>
			{:else}
				<p class="hx-muted hx-summary">{derivedSummary(computers, summary)}</p>
			{/if}
		</div>
	</header>

	{#if errorMessage}
		<div class="hx-notice" role="alert">
			<div class="hx-notice-copy">
				<strong>{computers.length > 0 ? 'Could not refresh' : 'This page could not load'}</strong>
				<span>{errorMessage}</span>
			</div>
			{#if onRefresh}
				<button type="button" class="hx-btn" disabled={loading} onclick={() => onRefresh?.()}>
					{loading ? 'Retrying…' : computers.length > 0 ? 'Retry' : 'Try again'}
				</button>
			{/if}
		</div>
	{/if}
	{#if loading && computers.length === 0 && !errorMessage}
		<p class="hx-empty" role="status">Loading computers…</p>
	{:else if computers.length === 0 && !errorMessage}
		<div class="hx-empty">
			<strong>No computers yet</strong><span>Install Harness on a computer and connect it.</span>
		</div>
	{:else if computers.length > 0}
		<div class="hx-two" aria-label="Computer list">
			{#each computers as card (card.id)}
				{@const rows = computerRunRows(card)}
				<section
					class="hx-card"
					class:is-sel={selectedId === card.id}
					data-computer-id={card.id}
					data-status={card.status}
				>
					<div class="hx-sec">
						<div class="hx-title-col">
							<button
								type="button"
								class="hx-title-btn"
								onclick={() => (selectedId = selectedId === card.id ? null : card.id)}
							>
								<h2>{card.id}</h2>
							</button>
							<p class="hx-muted">{cardSubtitle(card, now)}</p>
						</div>
						<span class="hx-pill" data-status={card.status}>{card.statusLabel}</span>
					</div>
					{#if card.online}
						<div class="hx-loads">
							<LoadMeter
								cpu={card.load.cpu}
								memory={card.load.memory}
								disk={card.load.disk}
								memoryDetail={memoryDetailLine(card)}
								diskDetail={diskDetailLine(card)}
								offline={false}
								label={`${card.id} load`}
							/>
						</div>
						{#if rows.length > 0}
							<div class="hx-runs">
								{#each rows.slice(0, 4) as run (run.key)}
									{@render runRow(run)}
								{/each}
							</div>
						{:else}
							<p class="hx-muted hx-ldx">{idleCopy(card)}</p>
						{/if}
						<div class="hx-cft">
							<span class="hx-muted hx-slot">{card.slotLine}</span>
							{#if rows.length > 4}
								<button type="button" class="hx-lnk" onclick={() => (selectedId = card.id)}
									>Show all {rows.length}</button
								>
							{/if}
							{#if canShowAction(card)}<div class="hx-actions">
									{@render modeButtons(card)}
								</div>{/if}
						</div>
					{:else}
						<p class="hx-muted hx-ldx">{idleCopy(card)}</p>
					{/if}
				</section>
			{/each}
		</div>
	{/if}

	{#if selected}
		<aside
			class="hx-panel"
			aria-label={`Details for ${selected.id}`}
			data-computer-panel={selected.id}
		>
			<div class="hx-panel-head">
				<div>
					<h2>{selected.id}</h2>
					<p class="hx-muted">{cardSubtitle(selected, now)}</p>
				</div>
				<button type="button" class="hx-btn" onclick={() => (selectedId = null)}>Close</button>
			</div>
			<div class="hx-pill-row">
				<span class="hx-pill" data-status={selected.status}>{selected.statusLabel}</span>
			</div>
			{#if canShowAction(selected)}<div class="hx-actions">
					{@render modeButtons(selected)}
				</div>{/if}
			{#if selected.online}
				<div class="hx-loads">
					<LoadMeter
						cpu={selected.load.cpu}
						memory={selected.load.memory}
						disk={selected.load.disk}
						memoryDetail={memoryDetailLine(selected)}
						diskDetail={diskDetailLine(selected)}
						offline={false}
						label={`${selected.id} load details`}
					/>
				</div>
				{#if selected.status === 'online'}
					<DetailList rows={modeHelp} rowKey={(r) => r.key} grouped={false} className="hx-box">
						{#snippet label(r)}{r.key}{/snippet}
						{#snippet children(r)}{r.value}{/snippet}
					</DetailList>
				{/if}
			{:else}<p class="hx-muted">{idleCopy(selected)}</p>{/if}
			{#if computerRunRows(selected).length > 0}
				<div class="hx-box-list">
					{#each computerRunRows(selected) as run (run.key)}
						{@render runRow(run)}
					{/each}
				</div>
			{/if}
			<DetailList
				rows={detailRows(selected)}
				rowKey={(r) => r.key}
				grouped={false}
				className="hx-box"
			>
				{#snippet label(r)}{r.key}{/snippet}
				{#snippet children(r)}{r.value}{/snippet}
			</DetailList>
		</aside>
	{/if}
</main>

<style>
	.hx-page {
		display: grid;
		align-content: start;
		box-sizing: border-box;
		min-width: 0;
		gap: var(--hx-space-18);
		padding: 0;
		overflow-x: hidden;
		color: var(--hx-color-text);
	}
	.hx-head,
	.hx-sec,
	.hx-cft,
	.hx-panel-head,
	.hx-notice,
	.hx-run-row,
	.hx-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8);
		justify-content: space-between;
	}
	.hx-head-copy,
	.hx-title-col,
	.hx-run-copy,
	.hx-empty {
		display: grid;
		gap: var(--hx-space-4);
		min-width: 0;
	}
	.hx-two {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--hx-space-14);
		align-items: start;
	}
	.hx-card,
	.hx-panel,
	.hx-notice {
		border-radius: var(--hx-radius-xlarge);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-surface-raised);
	}
	.hx-card {
		display: flex;
		flex-direction: column;
		padding: var(--hx-space-16);
		min-width: 0;
	}
	.hx-card.is-sel {
		border-color: var(--hx-color-primary);
		background: var(--hx-color-primary-wash);
	}
	.hx-sec {
		align-items: flex-start;
		flex-wrap: nowrap;
		padding-bottom: var(--hx-space-12);
		gap: var(--hx-space-10);
	}
	.hx-sec .hx-muted {
		margin-top: var(--hx-space-3);
	}
	.hx-title-btn {
		background: none;
		border: 0;
		padding: 0;
		text-align: left;
		color: inherit;
		cursor: pointer;
		font: inherit;
	}
	.hx-head h1,
	.hx-sec h2,
	.hx-panel h2,
	.hx-muted,
	.hx-empty {
		margin: 0;
	}
	.hx-head h1 {
		font-size: var(--hx-type-size-2xl);
		font-weight: var(--hx-style-weight-demibold);
		line-height: var(--hx-space-30);
	}
	.hx-head {
		justify-content: flex-start;
		text-align: left;
		padding-bottom: 0;
	}
	.hx-head-copy {
		gap: var(--hx-space-3);
		justify-items: start;
	}
	.hx-title-col {
		gap: 0;
	}
	.hx-sec h2,
	.hx-panel h2 {
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-demibold);
		line-height: var(--hx-style-leading-normal);
		overflow-wrap: anywhere;
	}
	.hx-muted {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact-plus);
		line-height: var(--hx-style-leading-normal);
		overflow-wrap: anywhere;
	}
	.hx-summary-blank {
		min-height: 20px;
	}
	.hx-loads {
		padding: 0;
	}
	.hx-icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 34px;
		height: 34px;
		border-radius: var(--hx-radius);
		background: color-mix(in srgb, var(--hx-color-design-grey) 10%, transparent);
		color: var(--hx-color-text-muted);
	}
	.hx-icon svg {
		width: 16px;
		height: 16px;
	}
	.hx-run-copy {
		flex: 1 1 0;
		overflow-wrap: anywhere;
		gap: 0;
	}
	.hx-run-copy strong {
		font-size: var(--hx-type-size-setting);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-normal);
	}
	.hx-run-copy .hx-muted {
		margin-top: var(--hx-space-2);
	}
	.hx-run-row > .hx-muted {
		max-width: 35%;
		text-align: right;
	}
	.hx-ldx {
		padding: var(--hx-space-12) 0;
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.hx-ldx:last-child {
		padding-bottom: 0;
	}
	.hx-runs {
		display: grid;
	}
	.hx-run-row {
		flex-wrap: nowrap;
		gap: var(--hx-space-12);
		padding: var(--hx-space-12) 0;
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
		font-size: var(--hx-type-size-sm);
	}
	.hx-cft {
		flex-wrap: nowrap;
		gap: var(--hx-space-8);
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
		padding-top: var(--hx-space-12);
		min-height: 44px;
	}
	.hx-slot {
		flex: 1 1 0;
		min-width: 0;
	}
	.hx-actions {
		flex: none;
		justify-content: flex-end;
	}
	.hx-pill {
		display: inline-flex;
		flex: none;
		align-items: center;
		padding: var(--hx-space-2) var(--hx-space-9);
		border-radius: var(--hx-radius-pill);
		border: none;
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-space-18);
		white-space: nowrap;
	}
	.hx-pill[data-status='online'] {
		border-color: var(--hx-color-success-line);
		background: var(--hx-color-success-soft);
		color: var(--hx-color-success);
	}
	.hx-pill[data-status='draining'],
	.hx-pill[data-status='paused'] {
		border-color: var(--hx-color-warning-line);
		background: var(--hx-color-warning-soft);
		color: var(--hx-color-warning-ink);
	}
	.hx-pill[data-status='offline'] {
		background: color-mix(in srgb, var(--hx-color-design-grey) 14%, transparent);
		color: var(--hx-color-text);
	}
	.hx-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 32px;
		min-height: 32px;
		padding: 0 var(--hx-space-12);
		border-radius: var(--hx-radius-pill);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		background: color-mix(in srgb, var(--hx-color-design-grey) 10%, transparent);
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
		white-space: nowrap;
	}
	.hx-btn.is-primary {
		background: var(--hx-color-primary);
		border-color: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
	}
	.hx-btn:disabled {
		opacity: var(--hx-opacity-dim);
		cursor: not-allowed;
	}
	.hx-lnk {
		background: none;
		border: 0;
		padding: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact-plus);
		white-space: nowrap;
		cursor: pointer;
	}
	.hx-notice {
		flex-direction: column;
		align-items: flex-start;
		gap: var(--hx-space-12);
		padding: var(--hx-space-16);
		border-color: var(--hx-color-border);
		background: var(--hx-color-surface-raised);
		font-size: var(--hx-type-size-sm);
	}
	.hx-notice-copy {
		display: grid;
		gap: var(--hx-space-2);
	}
	.hx-notice-copy strong {
		font-size: var(--hx-type-size-base);
		line-height: var(--hx-space-24);
	}
	.hx-notice-copy span {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact-plus);
		line-height: var(--hx-style-leading-tab);
	}
	.hx-notice .hx-btn {
		height: 42px;
		min-height: 42px;
		border: none;
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
	}
	.hx-empty {
		padding: var(--hx-space-24) var(--hx-space-16);
		text-align: center;
		justify-items: center;
		color: var(--hx-color-text-muted);
		border: var(--hx-border-thin) dashed var(--hx-color-border);
		border-radius: var(--hx-radius-large);
		font-size: var(--hx-type-size-sm);
	}
	.hx-panel {
		display: grid;
		gap: var(--hx-space-12);
		padding: var(--hx-space-16);
	}
	.hx-panel :global(.hx-box) {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--hx-space-8) var(--hx-space-16);
		padding: var(--hx-space-12);
		font-size: var(--hx-type-size-xs);
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-surface);
	}
	.hx-panel :global(.hx-box dt) {
		color: var(--hx-color-text-muted);
	}
	.hx-panel :global(.hx-box dd) {
		margin: 0;
		overflow-wrap: anywhere;
	}
	@media (max-width: 960px) {
		.hx-two {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 640px) {
		.hx-page {
			padding: 0;
			gap: var(--hx-space-14);
		}
		.hx-card {
			padding: var(--hx-space-14);
		}
		:global(.hs-shell[data-page='computers']) .hx-head h1 {
			display: none;
		}
		.hx-btn {
			height: 40px;
			min-height: 40px;
		}
		.hx-run-copy .hx-muted {
			margin-top: var(--hx-space-3);
		}
	}
</style>
