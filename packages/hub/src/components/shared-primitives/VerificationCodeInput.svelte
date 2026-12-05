<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_26uv7jvokh -->
<script module lang="ts">
	export const example = {
		label: 'One-time code'
	};
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-input-text
	class="verification-code-input"
	data-harness-component="verification-code-input"
	aria-label={label}
	autocomplete="one-time-code"
	spellcheck="false"
/>

<style>
	.verification-code-input {
		box-sizing: border-box;
		display: block;
		width: 630px;
		max-width: 100%;
		height: 44px;
		margin: 0;
		padding: 0 12px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-info-line);
		border-radius: 8px;
		font: inherit;
		font-size: var(--hx-type-size-compact);
		color: inherit;
	}
</style>
