<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_j6dixzkpxp -->
<script module lang="ts">
	import type { PlanStepRowProps } from './PlanStepRow.types';

	export const example: PlanStepRowProps = { text: 'Agree the five sections' };
</script>

<script lang="ts">
	let { text, done = true }: PlanStepRowProps = $props();
</script>

<hx-li class="plan-step-row" data-harness-component="plan-step-row"
	><hx-svg
		class="plan-step-row-icon"
		class:plan-step-row-icon-open={!done}
		viewBox="0 0 10 10"
		aria-hidden="true"
		>{#if done}<hx-svg-circle cx="5" cy="5" r="4.5" fill="currentColor" />{:else}<hx-svg-circle
				cx="5"
				cy="5"
				r="4.5"
				fill="none"
				stroke="currentColor"
				stroke-width="1"
			/>{/if}</hx-svg
	><hx-span class="plan-step-row-text">{text}</hx-span></hx-li
>

<style>
	.plan-step-row {
		display: flex;
		align-items: center;
		margin: 0;
		padding: 0;
		list-style: none;
		line-height: 19px;
		color: var(--hx-color-text-dialog);
		font-size: 13px;
		font-weight: 400;
	}

	.plan-step-row-icon {
		display: block;
		flex: none;
		width: 8px;
		height: 8px;
		margin: 0 10px 0 0;
		padding: 0;
		border: 0;
		color: var(--hx-color-success);
	}

	.plan-step-row-icon-open {
		color: var(--hx-color-text-muted);
	}

	.plan-step-row-text {
		display: block;
		min-width: 0;
		margin: 0;
		padding: 0;
		white-space: nowrap;
		color: var(--hx-color-text-dialog);
		font-size: 13px;
		font-weight: 400;
	}
</style>
