<!-- @harness-uid u_loadmeter86z -->
<script module lang="ts">
	export const example = {
		cpu: 58,
		memory: 64,
		disk: 69,
		offline: false,
		memoryDetail: '41 of 64 GB',
		diskDetail: '610 GB free'
	};
</script>

<script lang="ts">
	import type { LoadMeterProps, LoadMeterRow, LoadMeterTone } from './LoadMeter.types';

	const DEFAULT_THRESHOLD = 85;

	let {
		cpu = null,
		memory = null,
		disk = null,
		offline = false,
		loading = false,
		warningThreshold = DEFAULT_THRESHOLD,
		label = 'Computer load',
		cpuDetail,
		memoryDetail,
		diskDetail
	}: LoadMeterProps = $props();

	const cpuDefaultDetail = (raw: number) =>
		raw >= warningThreshold ? 'Very busy' : raw >= 50 ? 'Busy' : 'Room to spare';

	function toRow(
		key: 'cpu' | 'memory' | 'disk',
		metricLabel: string,
		raw: number | null | undefined,
		detail?: string
	): LoadMeterRow {
		if (offline) {
			return {
				key,
				label: metricLabel,
				value: null,
				displayValue: 'Unavailable',
				detail: '',
				widthPct: 0,
				tone: 'unavailable'
			};
		}
		if (typeof raw !== 'number' || !Number.isFinite(raw)) {
			return {
				key,
				label: metricLabel,
				value: null,
				displayValue: 'Not reported',
				detail: detail ?? '',
				widthPct: 0,
				tone: 'unavailable'
			};
		}
		const clamped = Math.max(0, Math.min(100, raw));
		const tone: LoadMeterTone = raw >= warningThreshold ? 'warning' : 'normal';
		const rounded = Math.round(raw);
		return {
			key,
			label: metricLabel,
			value: rounded,
			displayValue: `${rounded}%`,
			detail: detail ?? (key === 'cpu' ? cpuDefaultDetail(raw) : ''),
			widthPct: clamped,
			tone
		};
	}

	const rows = $derived<LoadMeterRow[]>([
		toRow('cpu', 'CPU', cpu, cpuDetail),
		toRow('memory', 'Memory', memory, memoryDetail),
		toRow('disk', 'Disk', disk, diskDetail)
	]);

	const allUnavailable = $derived(rows.every((row) => row.tone === 'unavailable' && !row.detail));
</script>

<div
	data-part="LoadMeter"
	class="load-meter"
	role="group"
	aria-label={label}
	data-offline={offline ? 'true' : 'false'}
>
	{#if loading}
		<p class="load-empty" role="status">Loading…</p>
	{:else if allUnavailable}
		<p class="load-empty" role="status">
			{offline ? 'Current load unavailable while offline.' : 'Load metrics not reported.'}
		</p>
	{:else}
		{#each rows as row (row.key)}
			<div class="load-row" data-metric={row.key} data-tone={row.tone}>
				<div class="load-row-head">
					<span class="load-label">{row.label}</span>
					<span class="load-value" class:is-warning={row.tone === 'warning'}>
						{row.displayValue}
					</span>
				</div>
				{#if row.value !== null}
					<div
						class="load-track"
						role="meter"
						aria-label={row.label}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={row.value}
						aria-valuetext={`${row.displayValue}${row.tone === 'warning' ? ', high' : ''}`}
					>
						<div
							class="load-fill"
							class:is-warning={row.tone === 'warning'}
							style={`width: ${row.widthPct}%`}
						></div>
					</div>
				{:else}
					<div class="load-track is-unavailable" aria-hidden="true"></div>
				{/if}
				{#if row.detail}<span class="load-detail">{row.detail}</span>{/if}
			</div>
		{/each}
	{/if}
</div>

<style>
	.load-meter {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		column-gap: var(--hx-space-16);
		row-gap: var(--hx-space-6);
		padding: var(--hx-space-4) 0 var(--hx-space-14);
		min-width: 0;
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-compact-plus);
		line-height: var(--hx-style-leading-compact-copy);
	}

	.load-empty {
		grid-column: 1 / -1;
		margin: 0;
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}

	.load-row {
		grid-row: span 3;
		grid-template-rows: subgrid;
		display: grid;
		gap: var(--hx-space-6);
		min-width: 0;
	}

	.load-row-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--hx-space-6);
		flex-wrap: wrap;
		align-content: start;
		overflow-wrap: anywhere;
	}

	.load-label {
		color: var(--hx-color-text-supporting);
	}

	.load-value {
		font-variant-numeric: var(--hx-style-numeric-tabular);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-compact-copy);
		color: var(--hx-color-text);
	}

	.load-value.is-warning {
		color: var(--hx-color-text);
	}

	.load-detail {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact-plus);
		line-height: var(--hx-style-leading-compact-copy);
		overflow-wrap: anywhere;
	}

	.load-track {
		position: relative;
		height: var(--hx-space-6);
		border-radius: var(--hx-radius-pill);
		background: color-mix(in srgb, var(--hx-color-text) 8%, transparent);
		overflow: hidden;
	}

	.load-track.is-unavailable {
		border: var(--hx-border-thin) dashed var(--hx-color-border);
		background: transparent;
	}

	.load-fill {
		height: 100%;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-info);
		transition: width var(--hx-motion-fast) var(--hx-motion-ease);
	}

	.load-fill.is-warning {
		background: var(--hx-color-warning);
	}

	@media (prefers-reduced-motion: reduce) {
		.load-fill {
			transition: none;
		}
	}
</style>
