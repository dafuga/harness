<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { url: 'https://auth.openai.com/log-in' };
</script>

<script lang="ts">
	let { url }: { url: string } = $props();
	// Only web addresses become links, so a stored javascript: address stays plain text.
	const href = $derived(/^https?:\/\//i.test(url) ? url : undefined);
</script>

<hx-div
	class="address-field"
	role="group"
	aria-label="Address"
	data-harness-component="address-field"
>
	<hx-svg class="address-icon" viewBox="0 0 24 24" aria-hidden="true">
		<hx-svg-rect class="address-shape" x="5" y="11" width="14" height="9" rx="2"></hx-svg-rect>
		<hx-svg-path class="address-shape" d="M8 11V8a4 4 0 0 1 8 0v3"></hx-svg-path>
	</hx-svg>
	<hx-a class="address-link" {href}>{url}</hx-a>
</hx-div>

<style>
	.address-field {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 8px;
		flex: 1 1 0;
		width: 100%;
		min-width: 0;
		height: 34px;
		padding: 0 12px;
		background: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		font-size: 13.5px;
	}

	.address-icon {
		flex: none;
		width: 14px;
		height: 14px;
		color: var(--hx-color-text-muted);
	}

	.address-shape {
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.address-link {
		min-width: 0;
		overflow: hidden;
		color: var(--hx-color-info-ink);
		font-size: 13.5px;
		font-weight: 400;
		letter-spacing: normal;
		line-height: normal;
		text-decoration: none;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
</style>
