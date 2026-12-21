<!-- @harness-uid u_loadmeter86z -->
<script module lang="ts">
	export const example = {
		cpu: 42,
		memory: 88,
		disk: 85,
		offline: false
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
		warningThreshold = DEFAULT_THRESHOLD,
		label = 'Computer load'
	}: LoadMeterProps = $props();

	function toRow(
		key: 'cpu' | 'memory' | 'disk',
		metricLabel: string,
		raw: number | null | undefined
	): LoadMeterRow {
		if (offline) {
			return {
				key,
				label: metricLabel,
				value: null,
				displayValue: 'Unavailable',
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
			widthPct: clamped,
			tone
		};
	}

	const rows = $derived<LoadMeterRow[]>([
		toRow('cpu', 'CPU', cpu),
		toRow('memory', 'Memory', memory),
		toRow('disk', 'Disk', disk)
	]);

	const allUnavailable = $derived(rows.every((row) => row.tone === 'unavailable'));
</script>

<div
	data-part="LoadMeter"
	class="load-meter"
	role="group"
	aria-label={label}
	data-offline={offline ? 'true' : 'false'}
>
	{#if allUnavailable}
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
			</div>
		{/each}
	{/if}
</div>

<style>
	.load-meter {
		display: grid;
		gap: var(--hx-space-8);
		min-width: 0;
		color: var(--hx-color-text);
	}

	.load-empty {
		margin: 0;
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}

	.load-row {
		display: grid;
		gap: var(--hx-space-4);
		min-width: 0;
	}

	.load-row-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--hx-space-8);
		font-size: var(--hx-type-size-xs);
	}

	.load-label {
		color: var(--hx-color-text-supporting);
	}

	.load-value {
		font-variant-numeric: tabular-nums;
		font-weight: var(--hx-style-weight-semibold);
		color: var(--hx-color-text);
	}

	.load-value.is-warning {
		color: var(--hx-color-warning-ink);
	}

	.load-track {
		position: relative;
		height: var(--hx-space-6);
		border-radius: var(--hx-radius-round);
		background: var(--hx-color-surface-raised);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		overflow: hidden;
	}

	.load-track.is-unavailable {
		border-style: dashed;
		background: transparent;
	}

	.load-fill {
		height: 100%;
		border-radius: var(--hx-radius-round);
		background: var(--hx-color-text-muted);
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
