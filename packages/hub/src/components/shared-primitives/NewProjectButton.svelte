<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_neegxxwyxf -->
<script module lang="ts">
	export const example = { label: 'New project' };
</script>

<script lang="ts">
	let { label, onclick }: { label: string; onclick?: (event: MouseEvent) => void } = $props();
</script>

<hx-div class="new-project-action-slot" data-harness-component="new-project-button">
	<hx-button class="new-project-button" type="button" {onclick}>
		<hx-svg class="new-project-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
			<hx-svg-path
				d="M12 5v14M5 12h14"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			></hx-svg-path>
		</hx-svg>
		<hx-span class="new-project-label">{label}</hx-span>
	</hx-button>
</hx-div>

<style>
	.new-project-action-slot {
		display: flex;
		justify-content: flex-end;
		min-width: 0;
	}

	.new-project-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-8);
		flex: none;
		width: auto;
		min-width: 0;
		height: var(--hx-space-38);
		margin: 0;
		padding: 0 var(--hx-space-16);
		border: 0;
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-primary-fill);
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.new-project-icon {
		display: block;
		flex: none;
		width: var(--hx-space-16);
		height: var(--hx-space-16);
	}

	.new-project-label {
		display: inline-block;
		white-space: nowrap;
	}
</style>
