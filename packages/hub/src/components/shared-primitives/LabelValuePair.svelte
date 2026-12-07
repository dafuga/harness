<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_jff2i2hv23 -->
<script module lang="ts">
	export const example = { label: 'Task', value: 'Rotate OpenAI key' };
	export const examples = {
		VaultSettingsPage: { label: 'Studio Mac', value: 'Active now', variant: 'identity' },
		VaultImportDialog: { label: 'Source', value: 'Grok Bot', variant: 'list-row' as const }
	};
</script>

<script lang="ts">
	let {
		label,
		value,
		variant
	}: { label: string; value: string; variant?: 'identity' | 'list-row' } = $props();
</script>

<hx-div data-harness-component="label-value-pair" class="lvp" data-variant={variant}>
	<hx-span class="lvp-label">{label}</hx-span>
	<hx-span class="lvp-value">{value}</hx-span>
</hx-div>

<style>
	.lvp {
		display: block;
		margin: 0;
		padding: 0;
	}

	.lvp-label,
	.lvp-value {
		display: block;
		margin: 0;
		padding: 0;
		white-space: nowrap;
	}

	/* Line boxes match the design: label 17px, 2px gap, value 21px (40px total). */
	.lvp-label {
		height: 17px;
		line-height: 17px;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-regular);
	}

	.lvp-value {
		height: 21px;
		margin-top: var(--hx-space-2);
		line-height: 21px;
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
	}

	/* Identity variant: the name leads (16px semibold), its activity follows (13px muted), in an 86x44 box. */
	.lvp[data-variant='identity'] {
		width: 86px;
		height: 44px;
	}

	.lvp[data-variant='identity'] .lvp-label,
	.lvp[data-variant='identity'] .lvp-value {
		height: auto;
		margin-top: 0;
		letter-spacing: normal;
		line-height: var(--hx-style-leading-normal);
	}

	.lvp[data-variant='identity'] .lvp-label {
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-semibold);
	}

	.lvp[data-variant='identity'] .lvp-value {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
	}

	/* List row variant: label left, value right, one line in a 469x42 card row with a hairline below. */
	.lvp[data-variant='list-row'] {
		display: flex;
		align-items: center;
		justify-content: space-between;
		box-sizing: border-box;
		width: 469px;
		height: 42px;
		padding: var(--hx-space-12) var(--hx-space-16);
		border-radius: 0;
		background: var(--hx-color-surface-card);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
	}

	/* line-height normal, not the 1.5 leading token: 12 + 17 + 12 + 1 gives the 42px row. */
	.lvp[data-variant='list-row'] .lvp-label,
	.lvp[data-variant='list-row'] .lvp-value {
		height: auto;
		margin-top: 0;
		font-size: var(--hx-type-size-sm);
		letter-spacing: normal;
		line-height: normal;
	}

	.lvp[data-variant='list-row'] .lvp-label {
		color: var(--hx-color-text-muted);
		font-weight: var(--hx-style-weight-regular);
	}

	.lvp[data-variant='list-row'] .lvp-value {
		color: var(--hx-color-text-dialog);
		font-weight: var(--hx-style-weight-semibold);
	}
</style>
