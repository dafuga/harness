<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_epqedr77rl -->
<script module lang="ts">
	export const example = {
		heading: 'Cost',
		note: 'Runs within the free tier at the expected volume of under 200 pushes a day.'
	};
</script>

<script lang="ts">
	let { heading, note }: { heading: string; note: string } = $props();
</script>

<hx-section class="cost" data-harness-component="hub-view-spec-dialog-cost">
	<hx-h4 class="cost-heading">{heading}</hx-h4>
	<hx-p class="cost-note">{note}</hx-p>
</hx-section>

<style>
	.cost {
		margin: 0;
		padding: 4px;
		box-sizing: border-box;
		width: 100%;
		max-width: 100%;
		background: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
	}

	.cost-heading {
		display: block;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		box-shadow: none;
		font-size: 14px;
		font-weight: 700;
		line-height: 21px;
		white-space: nowrap;
		color: var(--hx-color-text-dialog);
	}

	.cost-note {
		display: block;
		margin: 7px 0 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		box-shadow: none;
		font-size: 13px;
		font-weight: 400;
		line-height: 20px;
		color: var(--hx-color-chip-grey-text);
	}

	@media (max-width: 600px) {
		.cost {
			padding: 4px 16px;
		}

		.cost-note {
			margin-top: 10px;
		}
	}
</style>
