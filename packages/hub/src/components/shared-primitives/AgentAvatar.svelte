<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { initials: 'CS' };
</script>

<script lang="ts">
	let { initials }: { initials: string } = $props();
</script>

<hx-span data-harness-component="agent-avatar" class="agent-avatar">{initials}</hx-span>

<style>
	.agent-avatar {
		display: flex;
		box-sizing: border-box;
		width: 36px;
		height: 36px;
		padding: 0;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		border: 1px solid var(--hx-color-success-line);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-selected);
		color: var(--hx-color-success-ink);
		font-family: var(--hx-font-family-body);
		font-size: 12px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}
</style>
