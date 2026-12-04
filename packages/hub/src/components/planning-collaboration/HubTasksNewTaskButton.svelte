<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_esl4b6unxi -->
<script module lang="ts">
	export const example = {
		label: 'New task'
	};
</script>

<script lang="ts">
	import AddButton from '../shared-primitives/AddButton.svelte';

	let { label }: { label: string } = $props();
</script>

<hx-div class="new-task-button" data-harness-component="hub-tasks-new-task-button">
	<AddButton {label} />
</hx-div>

<style>
	.new-task-button {
		box-sizing: border-box;
		display: inline-flex;
		margin: 0;
		padding: 0;
		border: 0;
	}

	@media (max-width: 600px) {
		.new-task-button {
			display: none;
		}
	}
</style>
