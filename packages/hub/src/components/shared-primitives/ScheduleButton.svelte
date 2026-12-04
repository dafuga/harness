<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_geep662i2j -->
<script module lang="ts">
	export const example = { label: 'Schedule' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="schedule-button" type="button" data-harness-component="schedule-button"
	>{label}</hx-button
>

<style>
	.schedule-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 102px;
		height: 34px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 14px;
		background: var(--hx-color-primary-soft);
		border: 1px solid var(--hx-color-primary-line);
		border-radius: 8px;
		color: var(--hx-color-primary-ink);
		font-size: 14px;
		font-weight: 700;
		line-height: 1;
		white-space: nowrap;
	}
</style>
