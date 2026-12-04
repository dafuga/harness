<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_thjgybjja7 -->
<script module lang="ts">
	export const example = { checked: false };
</script>

<script lang="ts">
	let { checked }: { checked: boolean } = $props();
</script>

<hx-span class="toggle-switch" data-state={checked ? 'on' : 'off'} aria-hidden="true">
	<hx-span class="toggle-knob"></hx-span>
</hx-span>

<style>
	.toggle-switch {
		display: inline-flex;
		align-items: center;
		box-sizing: border-box;
		width: 42px;
		height: 24px;
		padding: 2px;
		border-radius: 999px;
		background: var(--hx-color-border);
	}

	.toggle-knob {
		display: block;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: var(--hx-color-control);
		transform: translateX(0);
	}

	.toggle-switch[data-state='on'] .toggle-knob {
		transform: translateX(18px);
	}
</style>
