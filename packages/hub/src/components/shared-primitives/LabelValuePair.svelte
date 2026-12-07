<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_jff2i2hv23 -->
<script module lang="ts">
	export const example = { label: 'Task', value: 'Rotate OpenAI key' };
	export const examples = {
		VaultSettingsPage: { label: 'Studio Mac', value: 'Active now', variant: 'identity' },
		NewDeviceCodePage: {
			label: 'This device',
			value: 'harbor-mbp-2 (MacBook Pro, macOS)',
			variant: 'inline'
		}
	};
</script>

<script lang="ts">
	let { label, value, variant }: { label: string; value: string; variant?: 'identity' | 'inline' } =
		$props();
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

	/* Inline variant: label and value share one 13px line, 7px apart, the value semibold. */
	.lvp[data-variant='inline'] {
		display: flex;
		align-items: baseline;
		gap: var(--hx-space-7);
		width: max-content;
	}

	.lvp[data-variant='inline'] .lvp-label,
	.lvp[data-variant='inline'] .lvp-value {
		height: auto;
		margin-top: 0;
		letter-spacing: normal;
		font-size: var(--hx-type-size-compact);
		line-height: var(--hx-style-leading-snug);
	}

	.lvp[data-variant='inline'] .lvp-label {
		color: var(--hx-color-text-muted);
		font-weight: var(--hx-style-weight-regular);
	}

	.lvp[data-variant='inline'] .lvp-value {
		color: var(--hx-color-chip-grey-text);
		font-weight: var(--hx-style-weight-semibold);
	}
</style>
