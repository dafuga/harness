<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_edy5tfc5wc -->
<script lang="ts">
	import type { HomeLiveOverview } from '../../services/networking-security/LinkedHomeService.types';

	let { status }: { status?: HomeLiveOverview['moduleStatus'] } = $props();
	const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
	const timestamp = new Intl.DateTimeFormat('en-GB', {
		dateStyle: 'medium',
		timeStyle: 'short',
		timeZone: 'Europe/Lisbon'
	});
	const count = (value: number | null) => (value === null ? 'Unknown' : number.format(value));
	const eta = (value: number | null) =>
		value === null ? 'Unknown' : `${count(Math.ceil(value * 10) / 10)} h`;
</script>

<hx-details class="module-progress" data-harness-component="module-progress">
	<hx-summary>Module progress</hx-summary>
	{#if status}
		<hx-div class="readings">
			{#each status.projects as row (row.project)}
				<hx-section aria-label={row.project === 'harness' ? 'Harness' : 'Harbor'}>
					<hx-h2>{row.project === 'harness' ? 'Harness' : 'Harbor'}</hx-h2>
					{#if row.contracts && row.modules}
						<hx-p
							>{count(row.total)} planned{row.unscoped
								? ` · ${count(row.unscoped)} parent modules awaiting breakdown`
								: ''}</hx-p
						>
						<hx-p
							><hx-strong>Contracts</hx-strong>
							{count(row.contracts.written)} written · {count(row.contracts.reviewed)} reviewed · {count(
								row.contracts.missing
							)} missing{row.contracts.exempt
								? ` · ${count(row.contracts.exempt)} exempt`
								: ''}</hx-p
						>
						<hx-p
							><hx-strong>Modules</hx-strong>
							{count(row.modules.built)} built · {count(row.modules.landed)} landed on main</hx-p
						>
						<hx-p
							><hx-strong>Queue</hx-strong>
							{count(row.modules.queued)} queued · {count(row.modules.running)} running · {count(
								row.modules.failed
							)} failed</hx-p
						>
						<hx-p
							><hx-strong>Last hour</hx-strong>
							{row.lastHour
								.map(({ device, built }) => `${device ?? 'Unattributed'} ${count(built)}/h`)
								.join(' · ') || 'Device data unavailable'}</hx-p
						>
						<hx-p
							><hx-strong>{row.unscoped ? 'Scoped ETA' : 'ETA'}</hx-strong>
							{eta(row.etaHours)}{row.queuesUnavailable
								? ` · ${count(row.queuesUnavailable)} queues unreadable`
								: ''}</hx-p
						>
					{:else}
						<hx-p>Repository data unavailable.</hx-p>
					{/if}
				</hx-section>
			{/each}
		</hx-div>
		<hx-p class="stamp"
			>Read <hx-time datetime={status.asOf}
				>{timestamp.format(new Date(status.asOf))} Lisbon time</hx-time
			></hx-p
		>
	{:else}
		<hx-p>Waiting for module data from a linked computer.</hx-p>
	{/if}
</hx-details>

<style>
	.module-progress {
		margin-block: var(--hx-space-16);
	}
	summary {
		cursor: pointer;
		min-height: var(--hx-space-44);
		padding-block: var(--hx-space-12);
	}
	.readings {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
		gap: var(--hx-space-16);
	}
	section {
		display: grid;
		align-content: start;
		gap: var(--hx-space-8);
		min-width: 0;
		padding: var(--hx-space-16);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-large);
		overflow-wrap: anywhere;
	}
	h2,
	p {
		margin: 0;
	}
	h2 {
		font-size: inherit;
	}
	.stamp {
		margin-top: var(--hx-space-12);
	}
</style>
