<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_flxy4ebao6 -->
<script module lang="ts">
	export const example = {
		statusText: 'Waiting for approval from a trusted device…',
		countdownText: 'Code expires in 4:32'
	};
</script>

<script lang="ts">
	let { statusText, countdownText }: { statusText: string; countdownText: string } = $props();
</script>

<hx-section class="approval" data-harness-component="new-device-code-approval-status-and-expiry">
	<hx-div class="status">
		<hx-svg class="spinner" viewBox="0 0 24 24" aria-hidden="true">
			<hx-svg-circle
				cx="12"
				cy="12"
				r="9"
				fill="none"
				stroke="currentColor"
				stroke-width="3"
				stroke-linecap="round"
				stroke-dasharray="40 20"
			></hx-svg-circle>
		</hx-svg>
		<hx-span class="status-text">{statusText}</hx-span>
	</hx-div>
	<hx-span class="expiry">{countdownText}</hx-span>
</hx-section>

<style>
	.approval {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-16);
		margin: 0;
		padding: 0;
	}

	.status {
		display: flex;
		align-items: center;
		gap: var(--hx-space-9);
		color: var(--hx-color-chip-grey-text);
		font-size: var(--hx-type-size-sm);
		font-weight: 400;
		line-height: 20px;
	}

	.spinner {
		flex: none;
		width: 19px;
		height: 19px;
		color: var(--hx-color-primary-ink);
	}

	.status-text,
	.expiry {
		white-space: nowrap;
	}

	.expiry {
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
		font-weight: 600;
		line-height: 20px;
	}

	@media (max-width: 600px) {
		.approval {
			flex-direction: column;
			align-items: flex-start;
			gap: var(--hx-space-8);
		}

		.expiry {
			padding-left: calc(19px + var(--hx-space-9));
		}
	}
</style>
