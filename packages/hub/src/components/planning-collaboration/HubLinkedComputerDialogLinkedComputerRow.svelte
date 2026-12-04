<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { name: 'Office Mac', status: 'Online', online: true };
</script>

<script lang="ts">
	let {
		name,
		status,
		online
	}: {
		name: string;
		status: string;
		online: boolean;
	} = $props();
</script>

<hx-section
	class="linked-computer-row"
	data-harness-component="hub-linked-computer-dialog-linked-computer-row"
>
	<hx-div class="linked-computer-main">
		<hx-span class="linked-computer-tile" aria-hidden="true">
			<hx-svg
				class="linked-computer-icon"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<hx-svg-rect x="3" y="4" width="18" height="12" rx="2"></hx-svg-rect>
				<hx-svg-path d="M8 20h8M12 16v4"></hx-svg-path>
			</hx-svg>
		</hx-span>
		<hx-div class="linked-computer-name-line">
			<hx-span class="linked-computer-name">{name}</hx-span>
			<hx-span class="linked-computer-chip {online ? '' : 'is-offline'}">
				<hx-span class="linked-computer-dot"></hx-span>
				<hx-span>{status}</hx-span>
			</hx-span>
		</hx-div>
	</hx-div>
</hx-section>

<style>
	.linked-computer-row {
		display: block;
		margin: 0;
		padding: 0;
		min-width: 0;
	}

	.linked-computer-main {
		display: flex;
		align-items: center;
		gap: 14px;
		min-width: 0;
	}

	.linked-computer-tile {
		display: flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 40px;
		height: 40px;
		flex: 0 0 40px;
		border-radius: 10px;
		background: var(--hx-color-ask);
		color: var(--hx-color-text-supporting);
	}

	.linked-computer-icon {
		display: block;
		width: 20px;
		height: 20px;
		flex: 0 0 20px;
	}

	.linked-computer-name-line {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.linked-computer-name {
		display: block;
		margin: 0;
		padding: 0;
		font-size: 15px;
		font-weight: 600;
		line-height: 20px;
		color: var(--hx-color-text-dialog);
		white-space: nowrap;
	}

	.linked-computer-chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		box-sizing: border-box;
		height: 21px;
		margin: 0;
		padding: 3px 10px;
		border-radius: 999px;
		font-size: 12px;
		font-weight: 600;
		line-height: 15px;
		background: var(--hx-color-chip-run);
		color: var(--hx-color-success-ink);
		white-space: nowrap;
	}

	.linked-computer-chip.is-offline {
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-chip-grey-text);
	}

	.linked-computer-dot {
		display: block;
		box-sizing: border-box;
		width: 6px;
		height: 6px;
		flex: 0 0 6px;
		margin: 0;
		padding: 0;
		border-radius: 50%;
		background: var(--hx-color-chip-run-text);
	}

	.linked-computer-chip.is-offline .linked-computer-dot {
		background: var(--hx-color-chip-grey-text);
	}

	@media (max-width: 600px) {
		.linked-computer-row {
			display: none;
		}
	}
</style>
