<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ruqyx7ggfb -->
<script module lang="ts">
	export const example = { initials: 'HC' };
</script>

<script lang="ts">
	let { initials }: { initials: string } = $props();
</script>

<hx-span class="initials-avatar" data-harness-component="initials-avatar">{initials}</hx-span>

<style>
	.initials-avatar {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		margin: 0;
		padding: 0;
		border: 2px solid var(--hx-color-accent);
		border-radius: 999px;
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font-size: 10px;
		font-weight: 700;
		line-height: 1;
		white-space: nowrap;
	}
</style>
