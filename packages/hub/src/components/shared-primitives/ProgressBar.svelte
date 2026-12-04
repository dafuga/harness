<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_kgmxudlrag -->
<script module lang="ts">
	export const example = { label: 'Plan progress', value: 2, max: 5 };
</script>

<script lang="ts">
	let { label, value, max }: { label: string; value: number; max: number } = $props();

	const share = $derived(max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0);
	const width = $derived(`${Number.isFinite(share) ? share : 0}%`);
</script>

<hx-div
	class="track"
	role="progressbar"
	aria-label={label}
	aria-valuemin="0"
	aria-valuemax={max}
	aria-valuenow={value}
>
	<hx-span class="fill" style={`width: ${width}`}></hx-span>
</hx-div>

<style>
	.track {
		height: 7px;
		border-radius: var(--hx-radius-hairline);
		background: var(--hx-color-surface-card-line);
		overflow: hidden;
	}

	.fill {
		display: block;
		height: 100%;
		border-radius: var(--hx-radius-hairline);
		background: var(--hx-color-primary-fill);
	}
</style>
