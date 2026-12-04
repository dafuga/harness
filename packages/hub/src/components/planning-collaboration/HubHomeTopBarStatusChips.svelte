<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	/** Icon and tone are on/off flags, not text, so they never read as visible copy. */
	export type HubHomeTopBarStatusChip = {
		label: string;
		icon: { laptop: boolean; dot: boolean; bell: boolean; login: boolean };
		tone: { error: boolean; info: boolean };
	};

	export const example: { title: string; chips: HubHomeTopBarStatusChip[] } = {
		title: 'Home',
		chips: [
			{
				label: 'Laptop overloaded',
				icon: { laptop: true, dot: false, bell: false, login: false },
				tone: { error: false, info: false }
			},
			{
				label: '3 need you',
				icon: { laptop: false, dot: true, bell: false, login: false },
				tone: { error: true, info: false }
			},
			{
				label: '2 reminders due',
				icon: { laptop: false, dot: false, bell: true, login: false },
				tone: { error: false, info: false }
			},
			{
				label: '1 login needed',
				icon: { laptop: false, dot: false, bell: false, login: true },
				tone: { error: false, info: true }
			}
		]
	};
</script>

<script lang="ts">
	import StatusChip from '../shared-primitives/StatusChip.svelte';

	let { title, chips }: { title: string; chips: HubHomeTopBarStatusChip[] } = $props();

	const toneOf = (chip: HubHomeTopBarStatusChip) =>
		chip.tone.error ? 'error' : chip.tone.info ? 'info' : 'primary';
</script>

<hx-section data-harness-component="hub-home-top-bar-status-chips" class="top-bar">
	<hx-h2 class="title">{title}</hx-h2>
	<hx-div class="chips">
		{#each chips as chip (chip.label)}
			{#if chip.icon.laptop}
				<StatusChip label={chip.label} />
			{:else}
				<hx-span class="chip chip-{toneOf(chip)}">
					{#if chip.icon.dot}
						<hx-svg class="chip-icon chip-dot" viewBox="0 0 8 8" aria-hidden="true">
							<hx-svg-circle cx="4" cy="4" r="3" />
						</hx-svg>
					{:else if chip.icon.bell}
						<hx-svg class="chip-icon" viewBox="0 0 16 16" aria-hidden="true">
							<hx-svg-path d="M4 10.5V7a4 4 0 0 1 8 0v3.5l1.2 1.5H2.8z" />
							<hx-svg-path d="M6.5 14h3" />
						</hx-svg>
					{:else if chip.icon.login}
						<hx-svg class="chip-icon" viewBox="0 0 16 16" aria-hidden="true">
							<hx-svg-path d="M7 3H3.5v10H7" />
							<hx-svg-path d="M6.5 8h7M11 5.5 13.5 8 11 10.5" />
						</hx-svg>
					{/if}
					{chip.label}
				</hx-span>
			{/if}
		{/each}
	</hx-div>
</hx-section>

<style>
	.top-bar {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 100%;
		height: 58px;
		margin: 0;
		padding: 0 33px;
		border: 0;
		border-bottom: 1px solid var(--hx-color-border);
		border-radius: 0;
		color: var(--hx-color-text);
	}

	.title {
		margin: 0;
		font-size: 18px;
		font-weight: 600;
		line-height: 24px;
		color: var(--hx-color-text);
	}

	.chips {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.chip {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		flex: none;
		height: 30px;
		margin: 0;
		padding: 0 12px;
		border: 1px solid var(--hx-color-primary-line);
		border-radius: 999px;
		font-size: 12px;
		font-weight: 500;
		line-height: 1;
		white-space: nowrap;
	}

	.chip-primary {
		border-color: var(--hx-color-primary-line);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
	}

	.chip-error {
		border-color: var(--hx-color-error-line);
		background: var(--hx-color-error-soft);
		color: var(--hx-color-error-ink);
	}

	.chip-info {
		border-color: var(--hx-color-info-line);
		background: var(--hx-color-info-soft);
		color: var(--hx-color-info-ink);
	}

	.chip-icon {
		flex: none;
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
	}

	.chip-dot {
		width: 8px;
		height: 8px;
		fill: currentColor;
		stroke: none;
	}

	@media (max-width: 600px) {
		.top-bar {
			align-items: flex-start;
			height: auto;
			padding: 15px 16px;
		}

		.chips {
			display: none;
		}
	}
</style>
