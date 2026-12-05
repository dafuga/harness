<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_yq2cj4r3nc -->
<script module lang="ts">
	export const example = { label: 'People' };
</script>

<script lang="ts">
	let { label, size }: { label: string; size?: string } = $props();
</script>

<hx-section
	data-harness-component="section-heading"
	data-size={size === 'large' ? 'large' : undefined}
>
	<hx-h2>{label}</hx-h2>
</hx-section>

<style>
	section {
		margin: 0;
		padding: 0;
	}

	h2 {
		display: block;
		width: max-content;
		height: 20px;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: var(--hx-color-text);
		font-size: 17px;
		font-weight: 600;
		line-height: 20px;
		white-space: nowrap;
	}

	section[data-size='large'] h2 {
		height: 27px;
		font-size: 20px;
		font-weight: 700;
		line-height: 27px;
	}
</style>
