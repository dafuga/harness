<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_qdsqtkt6v6 -->
<script module lang="ts">
	export const example = { text: 'Owner' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span class="role-status-badge" data-harness-component="role-and-status-badge">{text}</hx-span>

<style>
	.role-status-badge {
		display: inline-flex;
		box-sizing: border-box;
		align-items: center;
		justify-content: center;
		min-width: 112px;
		height: 26px;
		padding: 5px 12px;
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text-supporting);
		font-size: 0.8125rem;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}
</style>
