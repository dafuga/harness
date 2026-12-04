<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_4kxsoi7ipw -->
<script module lang="ts">
	export const example = { text: 'Agree the five sections' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-li class="plan-step-row" data-harness-component="plan-step-row"
	><hx-svg class="plan-step-row-icon" viewBox="0 0 10 10" aria-hidden="true"
		><hx-svg-circle cx="5" cy="5" r="4.5" fill="currentColor" /></hx-svg
	><hx-span class="plan-step-row-text">{text}</hx-span></hx-li
>

<style>
	.plan-step-row {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		margin: 0;
		padding: 0;
		list-style: none;
		line-height: var(--hx-space-18);
		color: var(--hx-color-text-dialog);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
	}

	.plan-step-row-icon {
		display: block;
		flex: none;
		width: var(--hx-space-10);
		height: var(--hx-space-10);
		margin: 0;
		padding: 0;
		border: 0;
		color: var(--hx-color-success-ink);
	}

	.plan-step-row-text {
		display: block;
		min-width: 0;
		margin: 0;
		padding: 0;
		white-space: nowrap;
		color: var(--hx-color-text-dialog);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
	}
</style>
