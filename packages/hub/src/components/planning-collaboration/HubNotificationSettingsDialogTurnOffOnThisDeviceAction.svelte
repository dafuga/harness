<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Turn off on this device' };
</script>

<script lang="ts">
	import TurnOffButton from '../shared-primitives/TurnOffButton.svelte';

	let { label, onclick }: { label: string; onclick?: (event: MouseEvent) => void } = $props();
</script>

<hx-div
	class="turn-off-on-this-device-action"
	data-harness-component="hub-notification-settings-dialog-turn-off-on-this-device-action"
>
	<TurnOffButton {label} {onclick} />
</hx-div>

<style>
	.turn-off-on-this-device-action {
		display: inline-block;
		margin: 0;
		padding: 0;
	}
</style>
