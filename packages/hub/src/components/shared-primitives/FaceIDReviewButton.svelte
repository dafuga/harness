<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Review with Face ID' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="face-id-review-button" data-harness-component="face-idreview-button"
	><hx-svg
		class="face-id-review-button-icon"
		viewBox="0 0 18 18"
		width="18"
		height="18"
		fill="none"
		stroke="currentColor"
		stroke-width="1.6"
		stroke-linecap="round"
		aria-hidden="true"
		focusable="false"
	>
		<hx-svg-path
			d="M3 6V4a1 1 0 011-1h2M12 3h2a1 1 0 011 1v2M15 12v2a1 1 0 01-1 1h-2M6 15H4a1 1 0 01-1-1v-2M6.5 7v1.5M11.5 7v1.5M9 7v3h-1M6.8 12c1.3 1 3.1 1 4.4 0"
		/>
	</hx-svg><hx-span class="face-id-review-button-label">{label}</hx-span></hx-button
>

<style>
	.face-id-review-button {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		width: 100%;
		height: 46px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 1px 6px 1px 6px;
		background: var(--hx-color-primary-soft);
		border: 1px solid var(--hx-color-ask-line);
		border-radius: 10px;
		color: var(--hx-color-primary-ink);
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.face-id-review-button-icon {
		flex: 0 0 auto;
		display: block;
		width: 18px;
		height: 18px;
	}

	.face-id-review-button-label {
		display: inline-block;
		white-space: nowrap;
	}
</style>
