<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import {
		quotaSummary,
		type QuotaProvider,
		type QuotaReading
	} from '$reports/lib/projects-sessions/hub-home/quotaView';
	import '$reports/lib/styles/hub-home/opus-quota.css';
	let {
		quota,
		now,
		disconnected = false,
		loading = false,
		unavailable = false
	}: {
		quota: QuotaReading[] | null;
		now: number;
		disconnected?: boolean;
		loading?: boolean;
		unavailable?: boolean;
	} = $props();
	let dialog: HTMLDialogElement;
	const summary = $derived(quotaSummary(quota, now));
	const names: Record<QuotaProvider, string> = {
		claude: 'Claude',
		codex: 'Codex',
		gemini: 'Gemini',
		meta: 'Meta'
	};
	const value = (n: number | null) => (n === null ? 'Not measured' : n + '%');
	const display = $derived(
		loading ? 'Loading…' : unavailable ? 'Unavailable' : value(summary.left)
	);
	const label = $derived(
		loading
			? 'loading'
			: unavailable
				? 'unavailable'
				: summary.left === null
					? 'Not measured'
					: summary.left + '% left'
	);
	const ringValue = $derived(loading || unavailable ? 0 : (summary.left ?? 0));
	const date = new Intl.DateTimeFormat(undefined, {
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	});
</script>

<hx-button
	type="button"
	class="oq-button"
	data-part="QuotaMeter"
	data-state={loading
		? 'loading'
		: unavailable
			? 'unavailable'
			: summary.left === null
				? 'empty'
				: 'ready'}
	aria-haspopup="dialog"
	aria-label={'Quota, ' + label + (summary.low && !loading && !unavailable ? ', low' : '')}
	onclick={() => dialog.showModal()}
>
	<hx-span
		class="oq-ring"
		style={'--q:' + ringValue + '%'}
		data-low={summary.low && !loading && !unavailable}
		aria-hidden="true"
	></hx-span>
	<hx-strong>{display}</hx-strong><hx-span class="oq-label">quota left</hx-span>
</hx-button>
<hx-dialog bind:this={dialog} class="oq-dialog" aria-label="Quota">
	<hx-div class="oq-head"
		><hx-h2>Quota: {label}</hx-h2><hx-button
			type="button"
			aria-label="Close quota"
			onclick={() => dialog.close()}>×</hx-button
		></hx-div
	>
	<hx-p>The average of what is left this week.</hx-p>
	{#each summary.rows as row}
		<hx-section class="oq-reading" data-status={row.status}>
			<hx-div class="oq-head">
				<hx-strong
					>{names[row.provider]}{row.status === 'stale'
						? ' · Stale'
						: row.status === 'not-measured'
							? ' · Not measured'
							: ''}</hx-strong
				>
				{#if row.weekly !== null}
					<hx-span class="oq-state" data-warning={row.weekly < 20}
						>{row.weekly < 20 ? 'Low' : 'OK'}</hx-span
					>
				{/if}
			</hx-div>
			{#each [{ name: 'This week', left: row.weekly, reset: row.weeklyReset }, { name: '5 hours', left: row.session, reset: row.sessionReset }] as limit}
				<hx-div class="oq-line"
					><hx-span>{limit.name}</hx-span><hx-strong
						>{value(limit.left)}{limit.left === null ? '' : ' left'}</hx-strong
					>
					{#if limit.reset}<hx-span>Resets {date.format(new Date(limit.reset))}</hx-span
						>{/if}</hx-div
				>
				{#if limit.left !== null}<hx-div
						class="oq-bar"
						role="meter"
						aria-label={limit.name + ' left'}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={limit.left}
						><hx-span style={'width:' + limit.left + '%'} data-low={limit.left < 20}
						></hx-span></hx-div
					>{/if}
			{/each}
		</hx-section>
	{:else}
		<hx-p
			>{disconnected
				? 'Connect subscriptions in the Harness Mac app.'
				: 'No subscription readings available.'}</hx-p
		>
	{/each}
	{#each summary.missing as provider (provider)}
		<hx-section class="oq-reading" data-status="not-measured">
			<hx-strong>{names[provider]} · Not measured</hx-strong>
			<hx-p>No reading available for {names[provider]}.</hx-p>
		</hx-section>
	{/each}
</hx-dialog>

<style>
	@media (max-width: 640px) {
		:global(.hs-shell .oq-phone .oq-button) {
			padding: 0 var(--hx-space-6);
			gap: var(--hx-space-6);
			min-height: 44px;
			font-size: 16px;
		}
		:global(.hs-shell .oq-phone .oq-button strong) {
			font-size: 17.5px;
			line-height: 1.5;
			font-weight: 650;
		}
		:global(.hs-shell .oq-phone .oq-ring) {
			background: conic-gradient(
				var(--hx-color-primary) var(--q),
				var(--line2, var(--hx-color-border)) 0
			);
		}
		:global(.hs-shell .oq-phone .oq-ring)::before {
			background: var(--hx-color-background, var(--hx-color-surface));
		}
		:global(.hs-shell .hs-content:has(.opus-tasks) > .hs-page-head) {
			padding: 10px 16px 4px;
			height: 58px;
			box-sizing: border-box;
		}
		:global(.hs-shell .hs-content:has(.opus-tasks) > .hs-page-head .hs-phone-title) {
			font-size: 17.5px;
			font-weight: 700;
			line-height: 1.5;
		}
		:global(.hs-shell .hs-page-head .oq-phone) {
			gap: 2px;
			padding: 0;
		}
		:global(.hs-shell .hs-page-head .oq-phone .hs-nav-item),
		:global(.hs-shell .hs-page-head .oq-phone .oq-profile) {
			width: 44px;
			height: 44px;
			min-height: 44px;
			padding: 0;
			display: flex;
			align-items: center;
			justify-content: center;
		}
		:global(.hs-shell .hs-page-head .oq-phone .oq-profile span) {
			font-weight: 700;
		}
		:global(.hs-shell .hs-page-head .oq-phone .hs-nav-item svg) {
			width: 18px;
			height: 18px;
		}
	}
</style>
