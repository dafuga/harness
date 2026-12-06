<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_yq2cj4r3nc -->
<script module lang="ts">
	export const example = { label: 'People' };
	export const examples = {
		HubRemindersPage: { label: 'Work', count: '7 · 2 due now', variant: 'bar' }
	};
</script>

<script lang="ts">
	let {
		label,
		size,
		variant,
		count
	}: { label: string; size?: string; variant?: 'bar'; count?: string } = $props();
</script>

<hx-section
	data-harness-component="section-heading"
	data-size={size === 'large' ? 'large' : undefined}
	data-variant={variant}
>
	<hx-h2>{label}</hx-h2>{#if variant === 'bar' && count !== undefined}{' '}<hx-span
			class="section-count">{count}</hx-span
		>{/if}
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

	section[data-variant='bar'] {
		display: block;
		padding: 12px 16px 12px 16px;
		border-bottom: 1px solid var(--hx-color-border);
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font-size: 12px;
		font-weight: 600;
		letter-spacing: normal;
		line-height: 16.8px;
	}

	section[data-variant='bar'] h2 {
		display: inline;
		width: auto;
		height: auto;
		color: inherit;
		font-size: inherit;
		font-weight: inherit;
		line-height: inherit;
	}

	section[data-variant='bar'] .section-count {
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 400;
		letter-spacing: normal;
		line-height: 16.8px;
	}
</style>
